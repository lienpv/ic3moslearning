-- Preserve qualifying task_reports when editing an assignment (e.g. lowering times or threshold)
-- and align teacher_result_reports class visibility with teacher_assignments_get.
begin;

create or replace function public.teacher_assignments_put(
  p_token_hash text,
  p_day date,
  p_class_ids jsonb,
  p_no integer,
  p_items jsonb
)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  actor jsonb;
  cid uuid;
  cls public.classes;
  t public.topics;
  i jsonb;
  next_no integer;
begin
  perform pg_advisory_xact_lock(hashtextextended('bank:mutation', 0));
  actor := public.auth_session(p_token_hash);
  if actor is null then raise exception 'UNAUTHENTICATED'; end if;
  if actor->>'kind' <> 'teacher' or coalesce((actor->>'mustChangePassword')::boolean, true) then
    raise exception 'FORBIDDEN';
  end if;
  if p_day is null
    or jsonb_typeof(p_class_ids) is distinct from 'array'
    or jsonb_array_length(p_class_ids) < 1
    or jsonb_typeof(p_items) is distinct from 'array'
    or jsonb_array_length(p_items) < 1
    or (p_no is not null and p_no < 1) then
    raise exception 'INVALID_INPUT';
  end if;

  for i in select value from jsonb_array_elements(p_items) loop
    if i->>'topicId' is null
      or i->>'times' !~ '^[0-9]+$'
      or i->>'thr' !~ '^[0-9]+$'
      or (i->>'times')::int not between 1 and 20
      or (i->>'thr')::int not between 0 and 1000
      or public.assignment_topic_ready(i->>'topicId') is not true then
      raise exception 'QUIZ_NOT_READY';
    end if;
  end loop;

  for cid in select distinct (value#>>'{}')::uuid from jsonb_array_elements(p_class_ids) order by 1 loop
    perform public.teacher_lock_class(p_token_hash, cid);
    select * into cls from public.classes where id = cid for update;
    for i in select value from jsonb_array_elements(p_items) loop
      select * into t from public.topics where id = i->>'topicId';
      if t.id is null then raise exception 'NOT_FOUND'; end if;
      if not public.bank_test_can_assign((actor->>'id')::uuid, t.id) or t.khoi <> cls.khoi then
        raise exception 'FORBIDDEN';
      end if;
    end loop;

    if p_no is null then
      next_no := public.next_assignment_number(cid, p_day);
    else
      if not exists(select 1 from public.assignments where class_id = cid and day = p_day and task_no = p_no) then
        raise exception 'NOT_FOUND';
      end if;
      next_no := p_no;
      -- Only remove a student's completion report when the updated requirements are no longer satisfied.
      delete from public.task_reports tr
      where tr.class_id = cid
        and tr.day = p_day
        and tr.task_no = p_no
        and exists(
          select 1 from public.assignments a
          where a.class_id = cid
            and a.day = p_day
            and a.task_no = p_no
            and a.items is distinct from p_items
        )
        and exists(
          select 1 from jsonb_array_elements(p_items) req
          where (
            select count(*)
            from public.submissions sub
            where sub.student_id = tr.student_id
              and sub.class_id = cid
              and sub.day = p_day
              and sub.task_no = p_no
              and sub.topic_id = req->>'topicId'
              and sub.passed is true
              and sub.score >= (req->>'thr')::integer
          ) < (req->>'times')::integer
        );
    end if;

    insert into public.assignments(class_id, day, task_no, items)
    values(cid, p_day, next_no, p_items)
    on conflict(class_id, day, task_no) do update set items = excluded.items;
  end loop;

  return jsonb_build_object('ok', true);
end $$;

create or replace function public.teacher_result_reports(
  p_token_hash text,
  p_day date,
  p_class_id uuid
)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
  a jsonb;
  uid uuid;
  is_admin boolean;
  can_manage_school boolean;
  result jsonb;
begin
  a := public.auth_session(p_token_hash);
  if a is null then raise exception 'UNAUTHENTICATED'; end if;
  if a->>'kind' <> 'teacher' or coalesce((a->>'mustChangePassword')::boolean, true) then
    raise exception 'FORBIDDEN';
  end if;
  uid := (a->>'id')::uuid;
  is_admin := (a->>'role' = 'admin');
  can_manage_school := public.user_has_permission(uid, 'manage_classes');

  if p_class_id is not null then
    perform public.teacher_can_manage_class(p_token_hash, p_class_id);
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
    'className', c.name,
    'students', g.students
  ) order by c.name), '[]'::jsonb)
  into result
  from public.classes c
  cross join lateral (
    select jsonb_agg(jsonb_build_object(
      'studentId', r.student_id,
      'fullName', s.full_name,
      'machine', r.machine,
      'tasks', r.tasks,
      'at', r.at
    ) order by s.full_name) as students
    from (
      select
        tr.student_id,
        jsonb_agg(distinct tr.task_no order by tr.task_no) as tasks,
        max(tr.reported_at) as at,
        (array_agg(tr.machine order by tr.reported_at desc, tr.task_no desc))[1] as machine
      from public.task_reports tr
      where tr.class_id = c.id and tr.day = p_day
      group by tr.student_id
    ) r
    join public.students s on s.id = r.student_id and s.class_id = c.id
  ) g
  where (p_class_id is null or c.id = p_class_id)
    and (
      is_admin
      or c.teacher_id = uid
      or exists(select 1 from public.class_teachers ct where ct.class_id = c.id and ct.teacher_id = uid)
      or (can_manage_school and public.user_can_access_school(uid, c.school_id))
    )
    and g.students is not null;

  return jsonb_build_object('classes', result);
end $$;

revoke all on function
  public.teacher_assignments_put(text, date, jsonb, integer, jsonb),
  public.teacher_result_reports(text, date, uuid)
from public, anon, authenticated;

grant execute on function
  public.teacher_assignments_put(text, date, jsonb, integer, jsonb),
  public.teacher_result_reports(text, date, uuid)
to service_role;

commit;
