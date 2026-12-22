alter table public.schools add column require_pin boolean not null default true,
 add column exam_enabled boolean not null default false;
alter table public.classes add column require_pin boolean not null default true,
 add column exam_enabled boolean not null default false, add column allow_ai boolean not null default true;
alter table public.app_sessions add column roster_login boolean not null default false;

-- Keep the teacher's preferences. Overrides only change effective values.
create function public.class_learning_policy(p_class_id uuid) returns jsonb
language sql stable security definer set search_path='' as $$
 select jsonb_build_object('pin',s.require_pin and c.require_pin,'exam',s.exam_enabled or c.exam_enabled,
   'ai',s.ai_enabled and c.allow_ai and not (s.exam_enabled or c.exam_enabled))
 from public.classes c join public.schools s on s.id=c.school_id where c.id=p_class_id
$$;

create function public.teacher_settings(p_token_hash text) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare actor jsonb:=public.teacher_regular_actor(p_token_hash);
begin
 return (select jsonb_build_object(
  'school',jsonb_build_object('pin',s.require_pin,'exam',s.exam_enabled,'ai',s.ai_enabled),
  'classes',coalesce((select jsonb_agg(jsonb_build_object('id',c.id,'name',c.name,
   'preferences',jsonb_build_object('pin',c.require_pin,'exam',c.exam_enabled,'ai',c.allow_ai),
   'effective',public.class_learning_policy(c.id)) order by c.name,c.id)
  from public.classes c where c.school_id=s.id and c.teacher_id=(actor->>'id')::uuid),'[]'::jsonb))
 from public.schools s where s.id=(actor->>'schoolId')::uuid);
end$$;

create function public.teacher_settings_change(p_token_hash text,p_class_id uuid,p_key text,p_enabled boolean) returns jsonb
language plpgsql security definer set search_path='' as $$
declare actor jsonb:=public.teacher_regular_actor(p_token_hash);
 school uuid:=(actor->>'schoolId')::uuid; s public.schools; c public.classes;
begin
 if p_key is null or p_key not in ('pin','exam','ai') or p_enabled is null then raise exception 'INVALID_INPUT';end if;
 select * into strict s from public.schools where id=school for update;
 if p_class_id is null then
  if p_key='ai' and s.exam_enabled then raise exception 'CONFLICT';end if;
  update public.schools set require_pin=case when p_key='pin' then p_enabled else require_pin end,
   exam_enabled=case when p_key='exam' then p_enabled else exam_enabled end,
   ai_enabled=case when p_key='ai' then p_enabled else ai_enabled end where id=school;
 else
  select * into c from public.classes where id=p_class_id and school_id=school and teacher_id=(actor->>'id')::uuid for update;
  if not found then raise exception 'FORBIDDEN';end if;
  if (p_key='ai' and (s.exam_enabled or c.exam_enabled or not s.ai_enabled))
    or (p_key='exam' and s.exam_enabled) or (p_key='pin' and not s.require_pin) then raise exception 'CONFLICT';end if;
  update public.classes set require_pin=case when p_key='pin' then p_enabled else require_pin end,
   exam_enabled=case when p_key='exam' then p_enabled else exam_enabled end,
   allow_ai=case when p_key='ai' then p_enabled else allow_ai end where id=c.id;
 end if;
 if p_key='pin' and p_enabled then
  update public.app_sessions x set revoked_at=now() from public.students st join public.classes cl on cl.id=st.class_id
   where x.student_id=st.id and cl.school_id=school and (p_class_id is null or cl.id=p_class_id)
    and cl.require_pin and x.roster_login and x.revoked_at is null;
 end if;
 return public.teacher_settings(p_token_hash);
end$$;

create function public.login_roster(p_class_id uuid) returns jsonb language sql stable security definer set search_path='' as $$
 select public.public_students(p_class_id)||case when (public.class_learning_policy(p_class_id)->>'pin')::boolean=false then jsonb_build_object('pinRequired',false) else '{}'::jsonb end
$$;

create function public.roster_login(p_student_id uuid,p_token_hash text,p_window timestamptz) returns jsonb
language plpgsql security definer set search_path='' as $$
declare school uuid; cls uuid; student public.students;
begin
 select c.school_id,c.id into school,cls from public.students s join public.classes c on c.id=s.class_id where s.id=p_student_id;
 if not found then raise exception 'UNAUTHENTICATED';end if;
 perform 1 from public.schools where id=school for share;
 perform 1 from public.classes where id=cls and school_id=school for share;
 select * into student from public.students where id=p_student_id and class_id=cls for share;
 if not found or coalesce((public.class_learning_policy(cls)->>'pin')::boolean,true)
  or not public.teacher_student_roster_allowed(p_student_id,cls,(clock_timestamp() at time zone 'Asia/Ho_Chi_Minh')::date)
  then raise exception 'UNAUTHENTICATED';end if;
 insert into public.app_sessions(kind,token_hash,student_id,expires_at,roster_login)
 values('student',p_token_hash,p_student_id,now()+interval '12 hours',true);
 update public.login_attempts set attempts=greatest(attempts-1,0) where subject='student:'||p_student_id::text and window_start=p_window;
 return jsonb_build_object('fullName',student.full_name,'classId',cls);
end$$;

create function public.student_learning_policy(p_token_hash text) returns jsonb language sql stable security definer set search_path='' as $$
 select public.class_learning_policy((public.student_actor(p_token_hash)->>'classId')::uuid)
$$;
do $$declare f regprocedure;begin
 foreach f in array array['public.class_learning_policy(uuid)'::regprocedure,'public.teacher_settings(text)'::regprocedure,
 'public.teacher_settings_change(text,uuid,text,boolean)'::regprocedure,'public.login_roster(uuid)'::regprocedure,
 'public.roster_login(uuid,text,timestamptz)'::regprocedure,'public.student_learning_policy(text)'::regprocedure] loop
 execute format('revoke all on function %s from public,anon,authenticated',f);
 execute format('grant execute on function %s to service_role',f);
 end loop;
end$$;
