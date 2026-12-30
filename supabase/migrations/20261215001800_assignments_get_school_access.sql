-- Align teacher_assignments_get class visibility with teacher_catalog & teacher_can_manage_class
-- so admins/managers/assigned teachers can read and reload tasks for classes they manage.
begin;

create or replace function public.teacher_assignments_get(
  p_token_hash text,
  p_day date,
  p_class_id uuid
)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
  actor jsonb;
  uid uuid;
  is_admin boolean;
  can_manage_school boolean;
  assn public.assignments;
  items jsonb;
  tasks jsonb := '[]';
begin
  actor := public.auth_session(p_token_hash);
  if actor is null then raise exception 'UNAUTHENTICATED'; end if;
  if actor->>'kind' <> 'teacher' or coalesce((actor->>'mustChangePassword')::boolean, true) then
    raise exception 'FORBIDDEN';
  end if;
  uid := (actor->>'id')::uuid;
  is_admin := (actor->>'role' = 'admin');
  can_manage_school := public.user_has_permission(uid, 'manage_classes');

  if p_class_id is not null then
    perform public.teacher_can_manage_class(p_token_hash, p_class_id);
  end if;

  for assn in
    select a.*
    from public.assignments a
    join public.classes c on c.id = a.class_id
    where a.day = p_day
      and (p_class_id is null or a.class_id = p_class_id)
      and (
        is_admin
        or c.teacher_id = uid
        or exists(select 1 from public.class_teachers ct where ct.class_id = c.id and ct.teacher_id = uid)
        or (can_manage_school and public.user_can_access_school(uid, c.school_id))
      )
    order by c.name, a.task_no
  loop
    select coalesce(jsonb_agg(jsonb_build_object(
      'topicId', e.i->>'topicId',
      'times', (e.i->>'times')::int,
      'thr', (e.i->>'thr')::int,
      'chude', coalesce(
        (
          select v.question_snapshot->'topic'->>'chude'
          from public.attempts a
          join public.topic_versions v on v.id = a.version_id
          where a.class_id = assn.class_id
            and a.day = assn.day
            and a.task_no = assn.task_no
            and a.topic_id = t.id
          order by a.created_at desc
          limit 1
        ),
        case when public.bank_test_can_read(uid, t.id) then t.chude else '' end
      ),
      'test', coalesce(
        (
          select v.question_snapshot->'topic'->>'test'
          from public.attempts a
          join public.topic_versions v on v.id = a.version_id
          where a.class_id = assn.class_id
            and a.day = assn.day
            and a.task_no = assn.task_no
            and a.topic_id = t.id
          order by a.created_at desc
          limit 1
        ),
        case when public.bank_test_can_read(uid, t.id) then t.test else t.id end
      )
    ) order by e.ordinality), '[]'::jsonb)
    into items
    from jsonb_array_elements(assn.items) with ordinality e(i, ordinality)
    join public.topics t on t.id = e.i->>'topicId';

    tasks := tasks || jsonb_build_array(jsonb_build_object(
      'no', assn.task_no,
      'classId', assn.class_id,
      'className', (select name from public.classes where id = assn.class_id),
      'items', items
    ));
  end loop;

  return jsonb_build_object('tasks', tasks);
end $$;

revoke all on function public.teacher_assignments_get(text, date, uuid) from public, anon, authenticated;
grant execute on function public.teacher_assignments_get(text, date, uuid) to service_role;

commit;
