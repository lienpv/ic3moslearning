-- Include the student's class schedule (timetable versions + school period times) in student_today
-- so the quiz header can display a compact live countdown & clock bar matching the student UI.
begin;

create or replace function public.student_today(p_token_hash text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  a jsonb;
  x public.assignments;
  tasks jsonb := '[]';
  items jsonb;
  history jsonb;
  today date := (clock_timestamp() at time zone 'Asia/Ho_Chi_Minh')::date;
  uid uuid;
  cls record;
  v_times jsonb;
  v_versions jsonb;
  v_tt_owner uuid;
begin
  a := public.student_actor(p_token_hash);
  uid := (a->>'teacherId')::uuid;

  for x in
    select * from public.assignments
    where class_id = (a->>'classId')::uuid and day = today
    order by task_no
  loop
    select coalesce(jsonb_agg(jsonb_build_object(
      'topicId', i->>'topicId',
      'chude', t.chude,
      'test', t.test,
      'times', (i->>'times')::integer,
      'thr', (i->>'thr')::integer,
      'done', least(
        (i->>'times')::integer,
        (
          select count(*) from public.submissions sub
          where sub.student_id = (a->>'id')::uuid
            and sub.class_id = x.class_id
            and sub.day = today
            and sub.task_no = x.task_no
            and sub.topic_id = i->>'topicId'
            and sub.passed is true
        )
      )
    ) order by n), '[]')
    into items
    from jsonb_array_elements(x.items) with ordinality e(i, n)
    join public.topics t on t.id = i->>'topicId'
    where public.bank_test_can_read(uid, t.id);

    if jsonb_array_length(items) > 0 then
      tasks := tasks || jsonb_build_array(jsonb_build_object(
        'no', x.task_no,
        'reported', exists(
          select 1 from public.task_reports r
          where r.class_id = x.class_id
            and r.student_id = (a->>'id')::uuid
            and r.day = today
            and r.task_no = x.task_no
        ),
        'reportedAt', (
          select max(reported_at) from public.task_reports
          where class_id = x.class_id
            and day = today
            and task_no = x.task_no
            and student_id = (a->>'id')::uuid
        ),
        'items', items
      ));
    end if;
  end loop;

  select coalesce(jsonb_agg(jsonb_build_object(
    'attemptId', s.attempt_id,
    'topicId', s.topic_id,
    'chude', coalesce(v.question_snapshot->'topic'->>'chude', case when public.bank_test_can_read(uid, t.id) then t.chude else '' end),
    'test', coalesce(v.question_snapshot->'topic'->>'test', case when public.bank_test_can_read(uid, t.id) then t.test else s.topic_id end),
    'score', s.score,
    'passed', s.passed,
    'submittedAt', s.submitted_at,
    'taskNo', s.task_no
  ) order by s.submitted_at desc), '[]')
  into history
  from public.submissions s
  join public.topics t on t.id = s.topic_id
  left join public.attempts att on att.id = s.attempt_id
  left join public.topic_versions v on v.id = att.version_id
  where s.student_id = (a->>'id')::uuid
    and s.class_id = (a->>'classId')::uuid
    and s.day = today;

  select
    c.id,
    c.name,
    c.school_id,
    c.teacher_id,
    s.name as school_name,
    s.parent_id,
    case when sp.id is not null then sp.name || ' — ' || s.name else s.name end as school_label
  into cls
  from public.classes c
  left join public.schools s on s.id = c.school_id
  left join public.schools sp on sp.id = s.parent_id
  where c.id = (a->>'classId')::uuid;

  if cls.school_id is not null then
    select pt.times into v_times from public.school_period_times pt where pt.school_id = cls.school_id;
    if v_times is null and cls.parent_id is not null then
      select pt.times into v_times from public.school_period_times pt where pt.school_id = cls.parent_id;
    end if;
  end if;
  v_times := coalesce(v_times, '["","","","","","","",""]'::jsonb);

  v_tt_owner := cls.teacher_id;
  if not exists(select 1 from public.timetable_versions tv where tv.owner_id = v_tt_owner) then
    select ct.teacher_id into v_tt_owner
    from public.class_teachers ct
    where ct.class_id = cls.id
      and exists(select 1 from public.timetable_versions tv where tv.owner_id = ct.teacher_id)
    limit 1;
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
    'name', tv.name,
    'from', tv.from_date::text,
    'cells', tv.cells
  ) order by tv.from_date), '[]'::jsonb)
  into v_versions
  from public.timetable_versions tv
  where tv.owner_id = v_tt_owner;

  return jsonb_build_object(
    'className', cls.name,
    'grade', (a->>'grade')::integer,
    'day', today,
    'tasks', tasks,
    'history', history,
    'topics', public.student_topics(p_token_hash),
    'schedule', jsonb_build_object(
      'classId', cls.id,
      'className', cls.name,
      'schoolId', cls.school_id,
      'schoolName', cls.school_name,
      'schoolLabel', cls.school_label,
      'times', v_times,
      'versions', coalesce(v_versions, '[]'::jsonb)
    )
  );
end $$;

revoke all on function public.student_today(text) from public, anon, authenticated;
grant execute on function public.student_today(text) to service_role;

commit;
