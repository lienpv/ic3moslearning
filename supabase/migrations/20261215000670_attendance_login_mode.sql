-- Per-class attendance login is the single source of truth for PIN requirements.
begin;

create or replace function public.class_learning_policy(p_class_id uuid) returns jsonb
language sql stable security definer set search_path='' as $$
 select jsonb_build_object('pin',not c.locked,'exam',s.exam_enabled or c.exam_enabled,
   'ai',s.ai_enabled and c.allow_ai and not (s.exam_enabled or c.exam_enabled))
 from public.classes c join public.schools s on s.id=c.school_id where c.id=p_class_id
$$;

create or replace function public.teacher_settings(p_token_hash text) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare actor jsonb:=public.teacher_regular_actor(p_token_hash);
begin
 return (select jsonb_build_object(
  'school',jsonb_build_object('exam',s.exam_enabled,'ai',s.ai_enabled),
  'classes',coalesce((select jsonb_agg(jsonb_build_object('id',c.id,'name',c.name,
   'preferences',jsonb_build_object('exam',c.exam_enabled,'ai',c.allow_ai),
   'effective',public.class_learning_policy(c.id)) order by c.name,c.id)
  from public.classes c where c.school_id=s.id and c.teacher_id=(actor->>'id')::uuid),'[]'::jsonb))
 from public.schools s where s.id=(actor->>'schoolId')::uuid);
end$$;

create or replace function public.teacher_settings_change(p_token_hash text,p_class_id uuid,p_key text,p_enabled boolean) returns jsonb
language plpgsql security definer set search_path='' as $$
declare actor jsonb:=public.teacher_regular_actor(p_token_hash);
 school uuid:=(actor->>'schoolId')::uuid; s public.schools; c public.classes;
begin
 if p_key is null or p_key not in ('exam','ai') or p_enabled is null then raise exception 'INVALID_INPUT';end if;
 select * into strict s from public.schools where id=school for update;
 if p_class_id is null then
  if p_key='ai' and s.exam_enabled then raise exception 'CONFLICT';end if;
  update public.schools set
   exam_enabled=case when p_key='exam' then p_enabled else exam_enabled end,
   ai_enabled=case when p_key='ai' then p_enabled else ai_enabled end where id=school;
 else
  select * into c from public.classes where id=p_class_id and school_id=school and teacher_id=(actor->>'id')::uuid for update;
  if not found then raise exception 'FORBIDDEN';end if;
  if (p_key='ai' and (s.exam_enabled or c.exam_enabled or not s.ai_enabled))
    or (p_key='exam' and s.exam_enabled) then raise exception 'CONFLICT';end if;
  update public.classes set
   exam_enabled=case when p_key='exam' then p_enabled else exam_enabled end,
   allow_ai=case when p_key='ai' then p_enabled else allow_ai end where id=c.id;
 end if;
 return public.teacher_settings(p_token_hash);
end$$;

create or replace function public.login_roster(p_class_id uuid) returns jsonb language sql stable security definer set search_path='' as $$
 select public.public_students(p_class_id)||jsonb_build_object('pinRequired',coalesce((public.class_learning_policy(p_class_id)->>'pin')::boolean,true))
$$;

create or replace function public.auth_session(p_token_hash text) returns jsonb language sql stable security definer set search_path='' as $$
 select case when s.kind='teacher' then jsonb_build_object('kind','teacher','id',u.id,'schoolId',u.school_id,'displayName',u.display_name,'role',u.role,'mustChangePassword',u.must_change_password)
 else jsonb_build_object('kind','student','id',st.id,'schoolId',c.school_id,'displayName',st.full_name,'classId',c.id) end
 from public.app_sessions s left join public.users u on u.id=s.user_id left join public.students st on st.id=s.student_id left join public.classes c on c.id=st.class_id
 where s.token_hash=p_token_hash and s.revoked_at is null and s.expires_at>now()
 and ((s.kind='teacher' and u.id is not null) or (s.kind='student' and st.id is not null and (not s.roster_login or c.locked)))
$$;

commit;
