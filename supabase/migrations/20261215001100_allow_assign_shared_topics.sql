-- Allow teachers and admins to assign ready shared (system/school) topics directly,
-- while keeping history-purge restricted to admins or the owner of a private topic.
begin;

-- 1. Any readable test can be assigned (private own, school-shared, or system-shared).
create or replace function public.bank_test_can_assign(p_actor uuid, p_id text)
returns boolean language sql stable security definer set search_path = '' as $$
  select public.bank_test_can_read(p_actor, p_id)
$$;

-- 2. Keep history purge locked down: non-admins may only purge their OWN private topics.
create or replace function public.bank_history_actor(p_token text, p_topic text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  a jsonb;
  uid uuid;
begin
  a := public.teacher_content_actor(p_token);
  uid := (a->>'id')::uuid;
  if not exists(select 1 from public.topics where id = p_topic) then
    raise exception 'NOT_FOUND';
  end if;
  if a->>'role' = 'admin' then return a; end if;
  if not exists(
    select 1 from public.bank_test_policy(p_topic) p
    where p.owner_id = uid and p.effective_scope = 'private'
  ) then
    raise exception 'FORBIDDEN';
  end if;
  if exists(
    select 1 from public.classes c
    where c.id in (select public.bank_history_classes(p_topic))
      and c.teacher_id <> uid
  ) then
    raise exception 'BANK_HISTORY_SCOPE';
  end if;
  return a;
end $$;

-- 3. Preserve actorId in teacher_catalog alongside multi-school fields.
create or replace function public.teacher_catalog(p_token_hash text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  a jsonb;
  uid uuid;
  is_admin boolean;
begin
  a := public.teacher_content_actor(p_token_hash);
  uid := (a->>'id')::uuid;
  is_admin := (a->>'role' = 'admin');

  return jsonb_build_object(
    'actorId', uid,
    'classes', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', c.id,
        'name', c.name,
        'grade', c.khoi,
        'note', c.note,
        'locked', c.locked,
        'students', (select count(*) from public.students where class_id = c.id),
        'schoolId', c.school_id,
        'schoolName', s.name,
        'parentSchoolId', s.parent_id,
        'parentSchoolName', ps.name,
        'schoolLabel', case when ps.name is not null then ps.name || ' — ' || s.name else s.name end,
        'teacherId', c.teacher_id,
        'teacherName', u.display_name
      ) order by lower(coalesce(ps.name, s.name)), lower(s.name), c.name)
      from public.classes c
      join public.schools s on s.id = c.school_id
      left join public.schools ps on ps.id = s.parent_id
      join public.users u on u.id = c.teacher_id
      where is_admin or c.teacher_id = uid
    ), '[]'::jsonb),
    'students', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', st.id,
        'classId', st.class_id,
        'externalId', st.external_id,
        'fullName', st.full_name,
        'birthDate', st.birth_date,
        'note', st.note
      ) order by c.name, st.full_name)
      from public.students st
      join public.classes c on c.id = st.class_id
      where is_admin or c.teacher_id = uid
    ), '[]'::jsonb),
    'topics', public.teacher_question_bank_get(p_token_hash)->'tests'
  );
end $$;

-- 4. Student flows accept any assigned topic readable by the class's teacher (system/school/own private).
create or replace function public.student_topics(p_token_hash text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  a jsonb;
  items jsonb;
begin
  a := public.student_actor(p_token_hash);
  select x.items into items
  from public.assignments x
  where class_id = (a->>'classId')::uuid
    and day = (clock_timestamp() at time zone 'Asia/Ho_Chi_Minh')::date
  order by task_no desc
  limit 1;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', t.id,
      'chude', t.chude,
      'test', t.test,
      'programId', p.id,
      'programTitle', p.title
    ) order by p.title, t.chude, t.test)
    from public.topics t
    join public.bank_subjects s on s.id = t.bank_subject_id
    join public.bank_programs p on p.id = s.program_id
    where t.ready
      and t.khoi = (a->>'grade')::int
      and public.bank_test_can_read((a->>'teacherId')::uuid, t.id)
      and exists(
        select 1 from jsonb_array_elements(coalesce(items, '[]')) i
        where i->>'topicId' = t.id
      )
  ), '[]');
end $$;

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

  return jsonb_build_object(
    'className', (select name from public.classes where id = (a->>'classId')::uuid),
    'grade', (a->>'grade')::integer,
    'day', today,
    'tasks', tasks,
    'history', history,
    'topics', public.student_topics(p_token_hash)
  );
end $$;

create or replace function public.student_quiz_source(
  p_token_hash text,
  p_topic_id text,
  p_fresh boolean,
  p_request_id uuid
)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  a jsonb;
  x public.attempts;
  t public.topics;
  snapshot jsonb;
begin
  a := public.student_actor(p_token_hash);
  select * into x from public.attempts where student_id = (a->>'id')::uuid and start_request_id = p_request_id;
  if x.id is not null and x.topic_id <> p_topic_id then raise exception 'CONFLICT'; end if;
  if x.id is null and not p_fresh then
    select * into x from public.attempts
    where student_id = (a->>'id')::uuid
      and topic_id = p_topic_id
      and status = 'active'
      and expires_at > clock_timestamp();
  end if;
  if x.id is not null then
    if x.status = 'done' then raise exception 'ATTEMPT_FINISHED'; end if;
    if x.status = 'cancelled' then raise exception 'ATTEMPT_CANCELLED'; end if;
    if x.expires_at <= clock_timestamp() or x.status = 'expired' then raise exception 'ATTEMPT_EXPIRED'; end if;
    select question_snapshot into snapshot from public.topic_versions where id = x.version_id;
  else
    perform public.student_task_item(p_token_hash, p_topic_id);
    select * into t from public.topics
    where id = p_topic_id
      and khoi = (a->>'grade')::int
      and public.bank_test_can_read((a->>'teacherId')::uuid, id);
    if t.id is null then raise exception 'NOT_FOUND'; end if;
    if not t.ready then raise exception 'QUIZ_NOT_READY'; end if;
    snapshot := public.quiz_snapshot(p_topic_id);
  end if;
  return jsonb_build_object(
    'snapshot', snapshot,
    'hash', encode(sha256(convert_to(snapshot::text, 'UTF8')), 'hex')
  );
end $$;

revoke all on function
  public.bank_test_can_assign(uuid, text),
  public.bank_history_actor(text, text),
  public.teacher_catalog(text),
  public.student_topics(text),
  public.student_today(text),
  public.student_quiz_source(text, text, boolean, uuid)
from public, anon, authenticated;

grant execute on function
  public.bank_test_can_assign(uuid, text),
  public.bank_history_actor(text, text),
  public.teacher_catalog(text),
  public.student_topics(text),
  public.student_today(text),
  public.student_quiz_source(text, text, boolean, uuid)
to service_role;

commit;
