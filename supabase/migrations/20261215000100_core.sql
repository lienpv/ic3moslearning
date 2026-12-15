create table public.schools (
 id uuid primary key default gen_random_uuid(), name text not null,
 ai_enabled boolean not null default false
);
create table public.users (
 id uuid primary key default gen_random_uuid(), school_id uuid not null references public.schools,
 username text unique not null, password_hash text not null, display_name text not null,
 role text not null check (role in ('admin','teacher')), must_change_password boolean not null default true,
 unique(school_id,id)
);
create table public.classes (
 id uuid primary key default gen_random_uuid(), school_id uuid not null references public.schools,
 teacher_id uuid not null, khoi smallint not null check (khoi between 3 and 5), name text not null,
 note text not null default '', locked boolean not null default true,
 unique(school_id,name), unique(school_id,id), foreign key(school_id,teacher_id) references public.users(school_id,id)
);
create table public.students (
 id uuid primary key default gen_random_uuid(), class_id uuid not null references public.classes on delete cascade,
 full_name text not null, name_key text not null, note text not null default '', pin_hash text,
 unique(class_id,name_key), unique(id,class_id)
);
create table public.topics (
 id text primary key, khoi smallint not null check (khoi between 3 and 5), chude text not null, test text not null,
 kind text not null check (kind in ('shared','teacher')), owner_id uuid references public.users,
 legacy_form_id text, raw_total numeric not null default 0 check (raw_total>=0), ready boolean not null default false,
 check ((kind='shared' and owner_id is null) or (kind='teacher' and owner_id is not null))
);
create table public.questions (
 id uuid primary key default gen_random_uuid(), topic_id text not null references public.topics on delete cascade,
 position integer not null check (position>=0), legacy_id text,
 qtype text not null check(qtype in ('mc','cb','grid','hot')), body text not null,
 options jsonb not null default '[]', "rows" jsonb, answer jsonb not null default '[]',
 points numeric not null check (points>=0), image text, required boolean not null default true,
 unique(topic_id,position)
);
create table public.submissions (
 id uuid primary key default gen_random_uuid(), student_id uuid not null, class_id uuid not null,
 topic_id text not null references public.topics, submitted_at timestamptz not null default now(), day date not null,
 score numeric check(score is null or score between 0 and 1000), passed boolean,
 task_no integer not null default 0, machine text not null default '', legacy_key text unique,
 foreign key(student_id,class_id) references public.students(id,class_id)
);
create index submissions_class_day_idx on public.submissions(class_id,day,student_id);
create table public.app_sessions (
 id uuid primary key default gen_random_uuid(), token_hash text unique not null check(token_hash ~ '^[a-f0-9]{64}$'),
 kind text not null check(kind in ('teacher','student')), user_id uuid references public.users,
 student_id uuid references public.students, expires_at timestamptz not null, revoked_at timestamptz,
 created_at timestamptz not null default now(),
 check ((kind='teacher' and user_id is not null and student_id is null) or (kind='student' and student_id is not null and user_id is null))
);
create index sessions_user_idx on public.app_sessions(user_id) where revoked_at is null;
create table public.login_attempts (
 subject text primary key, window_start timestamptz not null default now(), attempts integer not null default 0 check(attempts>=0)
);
create table public.resource_revisions (
 school_id uuid not null references public.schools, resource_key text not null,
 revision bigint not null default 1 check(revision>0), primary key(school_id,resource_key)
);
create table public.legacy_records (
 id uuid primary key default gen_random_uuid(), school_id uuid not null references public.schools,
 collection text not null, source_key text not null, payload jsonb not null, imported_at timestamptz not null default now(),
 unique(school_id,collection,source_key)
);
create function public.health() returns jsonb language sql stable set search_path='' as $$select jsonb_build_object('ok',true)$$;

do $$declare t text;begin
 foreach t in array array['schools','users','classes','students','topics','questions','submissions','app_sessions','login_attempts','resource_revisions','legacy_records'] loop
  execute format('alter table public.%I enable row level security',t);
  execute format('revoke all on table public.%I from public, anon, authenticated',t);
  execute format('grant all on table public.%I to service_role',t);
 end loop;
end$$;
create function public.public_classes() returns jsonb language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(jsonb_build_object('id',c.id,'name',c.name,'khoi',c.khoi,'school',s.name) order by c.name),'[]'::jsonb) from public.classes c join public.schools s on s.id=c.school_id
$$;
create function public.public_students(p_class_id uuid) returns jsonb language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(jsonb_build_object('id',s.id,'fullName',s.full_name) order by s.full_name),'[]'::jsonb)
 from public.students s join public.classes c on c.id=s.class_id where c.id=p_class_id and not c.locked
$$;
create function public.auth_student_lookup(p_student_id uuid) returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('id',s.id,'classId',s.class_id,'fullName',s.full_name,'pinHash',s.pin_hash)
 from public.students s join public.classes c on c.id=s.class_id where s.id=p_student_id and not c.locked and s.pin_hash is not null
$$;
create function public.teacher_can_manage_class(p_token_hash text,p_class_id uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare a jsonb;begin
 a:=public.auth_session(p_token_hash);if a is null then raise exception 'UNAUTHENTICATED';end if;
 if a->>'kind'<>'teacher' or (a->>'mustChangePassword')::boolean or not exists(select 1 from public.classes where id=p_class_id and teacher_id=(a->>'id')::uuid) then raise exception 'FORBIDDEN';end if;
 return jsonb_build_object('ok',true);
end$$;
create function public.teacher_reset_pins(p_token_hash text,p_class_id uuid,p_pins jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare p jsonb;result jsonb;begin
 perform public.teacher_can_manage_class(p_token_hash,p_class_id);
 if jsonb_typeof(p_pins)<>'array' or jsonb_array_length(p_pins) not between 1 and 20 then raise exception 'INVALID_INPUT';end if;
 if (select count(distinct e->>'studentId') from jsonb_array_elements(p_pins) e)<>jsonb_array_length(p_pins) then raise exception 'INVALID_INPUT';end if;
 for p in select value from jsonb_array_elements(p_pins) order by value->>'studentId' loop
  if (p->>'pinHash') is null or p->>'pinHash' !~ '^ic3-pbkdf2\$1\$600000\$[a-f0-9]{32}\$[a-f0-9]{64}$' then raise exception 'INVALID_INPUT';end if;
  perform id from public.students where id=(p->>'studentId')::uuid and class_id=p_class_id for update;
  if not found then raise exception 'FORBIDDEN';end if;
  update public.students set pin_hash=p->>'pinHash' where id=(p->>'studentId')::uuid;
  update public.app_sessions set revoked_at=now() where student_id=(p->>'studentId')::uuid and revoked_at is null;
 end loop;
 insert into public.resource_revisions(school_id,resource_key) select school_id,'roster:'||id from public.classes where id=p_class_id
 on conflict(school_id,resource_key) do update set revision=public.resource_revisions.revision+1;
 select jsonb_agg(jsonb_build_object('studentId',id,'fullName',full_name) order by full_name) into result from public.students where id in(select(e->>'studentId')::uuid from jsonb_array_elements(p_pins) e);
 return result;
end$$;
revoke all on function public.health() from public,anon,authenticated;
grant execute on function public.health() to service_role;
alter default privileges in schema public revoke execute on functions from public;

create function public.auth_teacher_lookup(p_username text) returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('id',id,'passwordHash',password_hash,'displayName',display_name,'mustChangePassword',must_change_password)
 from public.users where username=p_username
$$;
create function public.auth_session(p_token_hash text) returns jsonb language sql stable security definer set search_path='' as $$
 select case when s.kind='teacher' then jsonb_build_object('kind','teacher','id',u.id,'schoolId',u.school_id,'displayName',u.display_name,'role',u.role,'mustChangePassword',u.must_change_password)
 else jsonb_build_object('kind','student','id',st.id,'schoolId',c.school_id,'displayName',st.full_name,'classId',c.id) end
 from public.app_sessions s left join public.users u on u.id=s.user_id left join public.students st on st.id=s.student_id left join public.classes c on c.id=st.class_id
 where s.token_hash=p_token_hash and s.revoked_at is null and s.expires_at>now()
 and ((s.kind='teacher' and u.id is not null) or (s.kind='student' and st.id is not null))
$$;
create function public.auth_create_session(p_kind text,p_actor_id uuid,p_token_hash text,p_credential_hash text,p_login_subject text,p_login_window timestamptz) returns jsonb language plpgsql security definer set search_path='' as $$
declare current_hash text;cls uuid;login_name text;expected_subject text;begin
 if p_kind='teacher' then
  select password_hash,username into current_hash,login_name from public.users where id=p_actor_id for update;
  expected_subject:='teacher:'||encode(sha256(convert_to(login_name,'UTF8')),'hex');
 elsif p_kind='student' then
  select class_id into cls from public.students where id=p_actor_id;
  perform id from public.classes where id=cls and not locked for share;
  if not found then raise exception 'FORBIDDEN';end if;
  select pin_hash into current_hash from public.students where id=p_actor_id and class_id=cls for update;
  expected_subject:='student:'||p_actor_id::text;
 else raise exception 'FORBIDDEN';end if;
 if current_hash is null or current_hash is distinct from p_credential_hash then raise exception 'UNAUTHENTICATED';end if;
 if p_login_subject is distinct from expected_subject or p_login_window is null then raise exception 'INVALID_INPUT';end if;
 insert into public.app_sessions(token_hash,kind,user_id,student_id,expires_at)
 values(p_token_hash,p_kind,case when p_kind='teacher' then p_actor_id end,case when p_kind='student' then p_actor_id end,now()+interval '12 hours');
 update public.login_attempts set attempts=greatest(attempts-1,0) where subject=expected_subject and window_start=p_login_window;
 return jsonb_build_object('ok',true);
end$$;
create function public.auth_logout(p_token_hash text) returns jsonb language plpgsql security definer set search_path='' as $$
begin update public.app_sessions set revoked_at=now() where token_hash=p_token_hash and revoked_at is null;return jsonb_build_object('ok',true);end$$;
create function public.auth_rate_check(p_subject text,p_max integer) returns jsonb language plpgsql security definer set search_path='' as $$
declare count_now integer;reserved_window timestamptz;is_allowed boolean;begin
 if length(p_subject)>100 or p_max<1 or p_max>20 then raise exception 'INVALID_INPUT';end if;
 insert into public.login_attempts(subject,window_start,attempts) values(p_subject,clock_timestamp(),1)
 on conflict(subject) do update set
 attempts=case when public.login_attempts.window_start<=clock_timestamp()-interval '60 seconds' then 1 else public.login_attempts.attempts+1 end,
 window_start=case when public.login_attempts.window_start<=clock_timestamp()-interval '60 seconds' then clock_timestamp() else public.login_attempts.window_start end
 where public.login_attempts.window_start<=clock_timestamp()-interval '60 seconds' or public.login_attempts.attempts<p_max
 returning attempts,window_start into count_now,reserved_window;
 is_allowed:=found;
 return jsonb_build_object('allowed',is_allowed,'window',reserved_window);
end$$;
create function public.auth_current_secret(p_token_hash text) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare a jsonb;result jsonb;begin
 a:=public.auth_session(p_token_hash);if a is null then raise exception 'UNAUTHENTICATED';end if;
 if a->>'kind'<>'teacher' then raise exception 'FORBIDDEN';end if;
 select jsonb_build_object('passwordHash',password_hash) into result from public.users where id=(a->>'id')::uuid;
 return result;
end$$;
create function public.auth_change_password(p_token_hash text,p_previous_hash text,p_new_hash text) returns jsonb language plpgsql security definer set search_path='' as $$
declare a jsonb;u public.users;sid uuid;begin
 a:=public.auth_session(p_token_hash);if a is null then raise exception 'UNAUTHENTICATED';end if;
 if a->>'kind'<>'teacher' then raise exception 'FORBIDDEN';end if;
 select * into u from public.users where id=(a->>'id')::uuid for update;
 if u.password_hash<>p_previous_hash then raise exception 'CONFLICT';end if;
 if p_new_hash !~ '^ic3-pbkdf2\$1\$600000\$[a-f0-9]{32}\$[a-f0-9]{64}$' then raise exception 'INVALID_INPUT';end if;
 update public.users set password_hash=p_new_hash,must_change_password=false where id=u.id;
 select id into sid from public.app_sessions where token_hash=p_token_hash;
 update public.app_sessions set revoked_at=now() where user_id=u.id and id<>sid and revoked_at is null;
 return jsonb_build_object('ok',true);
end$$;
create function public.teacher_overview(p_token_hash text) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare a jsonb;uid uuid;result jsonb;begin
 a:=public.auth_session(p_token_hash);if a is null then raise exception 'UNAUTHENTICATED';end if;
 if a->>'kind'<>'teacher' or (a->>'mustChangePassword')::boolean then raise exception 'FORBIDDEN';end if;
 uid:=(a->>'id')::uuid;
 select jsonb_build_object(
 'classes',coalesce((select jsonb_agg(jsonb_build_object('id',c.id,'name',c.name,'khoi',c.khoi,'students',(select count(*) from public.students where class_id=c.id)) order by c.name) from public.classes c where c.teacher_id=uid),'[]'::jsonb),
 'topics',(select count(*) from public.topics where (kind='shared' or owner_id=uid) and khoi in(select c.khoi from public.classes c where c.teacher_id=uid)),
 'questions',(select count(*) from public.questions q join public.topics t on t.id=q.topic_id where (t.kind='shared' or t.owner_id=uid) and t.khoi in(select c.khoi from public.classes c where c.teacher_id=uid)),
 'submissions',(select count(*) from public.submissions s join public.classes c on c.id=s.class_id where c.teacher_id=uid)) into result;
 return result;
end$$;
do $$declare f record;begin
 for f in select p.oid::regprocedure as signature from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and (p.proname like 'auth\_%' escape '\' or p.proname like 'public\_%' escape '\' or p.proname in('teacher_overview','teacher_can_manage_class','teacher_reset_pins')) loop
  execute format('revoke all on function %s from public,anon,authenticated',f.signature);
  execute format('grant execute on function %s to service_role',f.signature);
 end loop;
end$$;
