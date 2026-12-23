-- Keep every existing test/question/submission identifier while adding bank parents.
begin;
create table public.bank_programs(
 id uuid primary key default gen_random_uuid(),title text not null check(char_length(btrim(title)) between 1 and 160),
 grade smallint not null check(grade between 3 and 5),owner_id uuid references public.users on delete cascade,
 scope text not null default 'private' check(scope in('private','school','system')),
 scope_school_id uuid references public.schools,
 version bigint not null default 1 check(version>0),created_at timestamptz not null default now(),
 check((scope='school' and scope_school_id is not null)or(scope<>'school' and scope_school_id is null))
);
create unique index bank_program_name_idx on public.bank_programs(owner_id,grade,lower(btrim(title))) nulls not distinct;
create table public.bank_subjects(
 id uuid primary key default gen_random_uuid(),program_id uuid not null references public.bank_programs on delete cascade,
 title text not null check(char_length(btrim(title)) between 1 and 120),
 scope text not null default 'private' check(scope in('private','school','system')),scope_school_id uuid references public.schools,
 version bigint not null default 1 check(version>0),created_at timestamptz not null default now(),
 check((scope='school' and scope_school_id is not null)or(scope<>'school' and scope_school_id is null))
);
create unique index bank_subject_name_idx on public.bank_subjects(program_id,lower(btrim(title)));
alter table public.topics add column bank_subject_id uuid references public.bank_subjects;
alter table public.topics add column bank_scope text not null default 'private' check(bank_scope in('private','school','system'));
alter table public.topics add column bank_scope_school_id uuid references public.schools;
alter table public.topics add column copied_from_topic_id text;
alter table public.topics add constraint topics_bank_recipient_check check((bank_scope='school' and bank_scope_school_id is not null)or(bank_scope<>'school' and bank_scope_school_id is null));
do $$declare x record;begin for x in select conname from pg_constraint where conrelid='public.topics'::regclass and contype='c' and pg_get_constraintdef(oid) like '%kind%' and pg_get_constraintdef(oid) like '%owner_id%' loop execute format('alter table public.topics drop constraint %I',x.conname);end loop;end$$;
alter table public.topics add constraint topics_owner_kind_check check(kind='shared' or owner_id is not null);
create function public.bank_legacy_subject(p_owner uuid,p_grade smallint,p_title text,p_shared boolean)
returns uuid language plpgsql security definer set search_path='' as $$
declare pid uuid;sid uuid;caption text:='IC3 GS6 Spark Level '||(p_grade-2);begin
 perform pg_advisory_xact_lock(hashtextextended('bank:legacy:'||coalesce(p_owner::text,'system')||':'||p_grade,0));
 select id into pid from public.bank_programs where owner_id is not distinct from p_owner and grade=p_grade and lower(btrim(title))=lower(caption);
 if pid is null then insert into public.bank_programs(title,grade,owner_id,scope)values(caption,p_grade,p_owner,case when p_shared and p_owner is null then 'system' else 'private' end)returning id into pid;end if;
 select id into sid from public.bank_subjects where program_id=pid and lower(btrim(title))=lower(btrim(p_title));
 if sid is null then insert into public.bank_subjects(program_id,title)values(pid,btrim(p_title))returning id into sid;end if;
 return sid;
end$$;
insert into public.bank_programs(title,grade,scope)select 'IC3 GS6 Spark Level '||(g-2),g::smallint,'system' from generate_series(3,5)g;
update public.topics set bank_subject_id=public.bank_legacy_subject(owner_id,khoi,chude,kind='shared');
alter table public.topics alter column bank_subject_id set not null;
create index topics_bank_subject_idx on public.topics(bank_subject_id);
create function public.bank_subject_policy(p_id uuid)
returns table(owner_id uuid,grade smallint,effective_scope text,effective_school_id uuid,program_id uuid)
language sql stable security definer set search_path='' as $$
 select p.owner_id,p.grade,case when p.scope<>'private' then p.scope else s.scope end,
 case when p.scope<>'private' then p.scope_school_id else s.scope_school_id end,p.id
 from public.bank_subjects s join public.bank_programs p on p.id=s.program_id where s.id=p_id
$$;
create function public.bank_test_policy(p_id text)
returns table(owner_id uuid,grade smallint,effective_scope text,effective_school_id uuid,subject_id uuid,program_id uuid)
language sql stable security definer set search_path='' as $$
 select t.owner_id,s.grade,case when s.effective_scope<>'private' then s.effective_scope else t.bank_scope end,
 case when s.effective_scope<>'private' then s.effective_school_id else t.bank_scope_school_id end,t.bank_subject_id,s.program_id
 from public.topics t cross join lateral public.bank_subject_policy(t.bank_subject_id)s where t.id=p_id
$$;
create function public.bank_actor_can_read(p_actor uuid,p_owner uuid,p_scope text,p_school uuid)
returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.users u where u.id=p_actor and(u.role='admin' or u.id=p_owner or p_scope='system' or(p_scope='school' and p_school=u.school_id)))
$$;
create function public.bank_test_can_read(p_actor uuid,p_id text)
returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.bank_test_policy(p_id)p where public.bank_actor_can_read(p_actor,p.owner_id,p.effective_scope,p.effective_school_id))
$$;
create function public.bank_test_can_edit(p_actor uuid,p_id text)
returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.bank_test_policy(p_id)p join public.users u on u.id=p_actor where u.role='admin' or(p.owner_id=u.id and p.effective_scope='private'))
$$;
create function public.bank_test_can_assign(p_actor uuid,p_id text)
returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.bank_test_policy(p_id)p where p.owner_id=p_actor and p.effective_scope='private')
$$;
create function public.bank_subject_can_read(p_actor uuid,p_id uuid)
returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.bank_subject_policy(p_id)p where public.bank_actor_can_read(p_actor,p.owner_id,p.effective_scope,p.effective_school_id))
 or exists(select 1 from public.topics t where t.bank_subject_id=p_id and public.bank_test_can_read(p_actor,t.id))
$$;
create function public.bank_subject_can_edit(p_actor uuid,p_id uuid)
returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.bank_subject_policy(p_id)p join public.users u on u.id=p_actor where u.role='admin' or(p.owner_id=u.id and p.effective_scope='private'))
$$;
create function public.bank_program_can_read(p_actor uuid,p_id uuid)
returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.bank_programs p where p.id=p_id and public.bank_actor_can_read(p_actor,p.owner_id,p.scope,p.scope_school_id))
 or exists(select 1 from public.bank_subjects s where s.program_id=p_id and public.bank_subject_can_read(p_actor,s.id))
$$;
create function public.bank_program_can_edit(p_actor uuid,p_id uuid)
returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.bank_programs p join public.users u on u.id=p_actor where p.id=p_id and(u.role='admin' or(p.owner_id=u.id and p.scope='private')))
$$;
create function public.bank_attach_topic()
returns trigger language plpgsql security definer set search_path='' as $$
declare p record;caption text;begin
 if new.bank_subject_id is null then new.bank_subject_id:=public.bank_legacy_subject(new.owner_id,new.khoi,new.chude,new.kind='shared');end if;
 select * into p from public.bank_subject_policy(new.bank_subject_id);if not found or p.grade<>new.khoi then raise exception 'INVALID_INPUT';end if;
 select title into caption from public.bank_subjects where id=new.bank_subject_id;
 new.chude:=caption;new.owner_id:=p.owner_id;
 new.kind:=case when p.effective_scope<>'private' or new.bank_scope<>'private' then 'shared' else 'teacher' end;
 return new;
end$$;
create trigger bank_attach_topic before insert or update of bank_subject_id,bank_scope,bank_scope_school_id,khoi,chude,owner_id,kind on public.topics for each row execute function public.bank_attach_topic();
create function public.bank_sync_subject()
returns trigger language plpgsql security definer set search_path='' as $$
begin update public.topics set bank_subject_id=new.id where bank_subject_id=new.id;return new;end$$;
create trigger bank_sync_subject after update of title,program_id,scope,scope_school_id on public.bank_subjects for each row execute function public.bank_sync_subject();
create function public.bank_sync_program()
returns trigger language plpgsql security definer set search_path='' as $$
begin update public.topics set bank_subject_id=bank_subject_id where bank_subject_id in(select id from public.bank_subjects where program_id=new.id);return new;end$$;
create trigger bank_sync_program after update of title,grade,owner_id,scope,scope_school_id on public.bank_programs for each row execute function public.bank_sync_program();
create function public.teacher_question_bank_get(p_token_hash text)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare a jsonb;uid uuid;is_admin boolean;result jsonb;begin
 a:=public.teacher_content_actor(p_token_hash);uid:=(a->>'id')::uuid;is_admin:=a->>'role'='admin';
 result:=jsonb_build_object(
 'programs',coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'title',p.title,'grade',p.grade,'ownerId',p.owner_id,'scope',p.scope,'scopeSchoolId',p.scope_school_id,'effectiveScope',p.scope,'effectiveSchoolId',p.scope_school_id,'version',p.version,'canEdit',public.bank_program_can_edit(uid,p.id),'canShare',is_admin)order by p.grade,p.title,p.id)from public.bank_programs p where public.bank_program_can_read(uid,p.id)),'[]'::jsonb),
 'subjects',coalesce((select jsonb_agg(jsonb_build_object('id',s.id,'title',s.title,'programId',s.program_id,'grade',p.grade,'ownerId',p.owner_id,'scope',s.scope,'scopeSchoolId',s.scope_school_id,'effectiveScope',p.effective_scope,'effectiveSchoolId',p.effective_school_id,'version',s.version,'canEdit',public.bank_subject_can_edit(uid,s.id),'canShare',is_admin)order by p.grade,s.title,s.id)from public.bank_subjects s cross join lateral public.bank_subject_policy(s.id)p where public.bank_subject_can_read(uid,s.id)),'[]'::jsonb),
 'tests',coalesce((select jsonb_agg(jsonb_build_object('id',t.id,'externalId',t.external_id,'grade',t.khoi,'subject',t.chude,'title',t.test,'kind',t.kind,'formId',t.legacy_form_id,'ready',t.ready,'questions',(select count(*)from public.questions q where q.topic_id=t.id),'programId',p.program_id,'subjectId',t.bank_subject_id,'programTitle',bp.title,'ownerId',t.owner_id,'scope',t.bank_scope,'scopeSchoolId',t.bank_scope_school_id,'effectiveScope',p.effective_scope,'effectiveSchoolId',p.effective_school_id,'version',t.content_version,'canEdit',public.bank_test_can_edit(uid,t.id),'canShare',is_admin)order by t.khoi,t.chude,t.test,t.id)from public.topics t cross join lateral public.bank_test_policy(t.id)p join public.bank_programs bp on bp.id=p.program_id where public.bank_test_can_read(uid,t.id)),'[]'::jsonb));
 if is_admin then result:=result||jsonb_build_object('schools',coalesce((select jsonb_agg(jsonb_build_object('id',id,'name',name)order by name,id)from public.schools),'[]'::jsonb));end if;
 return result;
end$$;
alter table public.bank_programs enable row level security;
alter table public.bank_subjects enable row level security;
revoke all on public.bank_programs,public.bank_subjects from public,anon,authenticated;
grant all on public.bank_programs,public.bank_subjects to service_role;
do $$declare f record;begin for f in select p.oid::regprocedure signature from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and(p.proname like 'bank_%' or p.proname='teacher_question_bank_get')loop execute format('revoke all on function %s from public,anon,authenticated',f.signature);execute format('grant execute on function %s to service_role',f.signature);end loop;end$$;
commit;
