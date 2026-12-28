-- Teacher data health check & overview reconciliation (THI-08, NT-09).
begin;

create function public.teacher_health_check(p_token_hash text)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  actor jsonb := public.teacher_regular_actor(p_token_hash);
  uid uuid := (actor->>'id')::uuid;
  today date := (clock_timestamp() at time zone 'Asia/Ho_Chi_Minh')::date;
  v_summary jsonb;
  v_issues jsonb := '[]'::jsonb;
  rec record;
begin
  select jsonb_build_object(
    'classes', (select count(*) from public.classes c where c.teacher_id = uid),
    'students', (select count(*) from public.students s join public.classes c on c.id = s.class_id where c.teacher_id = uid),
    'topics', (select count(*) from public.topics t where public.bank_test_can_read(uid, t.id) and (exists(select 1 from public.classes c where c.teacher_id = uid and c.khoi = t.khoi) or t.owner_id = uid)),
    'readyTopics', (select count(*) from public.topics t where t.ready and public.bank_test_can_read(uid, t.id) and (exists(select 1 from public.classes c where c.teacher_id = uid and c.khoi = t.khoi) or t.owner_id = uid)),
    'notReadyTopics', (select count(*) from public.topics t where not t.ready and public.bank_test_can_read(uid, t.id) and (exists(select 1 from public.classes c where c.teacher_id = uid and c.khoi = t.khoi) or t.owner_id = uid)),
    'questions', (select count(*) from public.questions q join public.topics t on t.id = q.topic_id where public.bank_test_can_read(uid, t.id) and (exists(select 1 from public.classes c where c.teacher_id = uid and c.khoi = t.khoi) or t.owner_id = uid)),
    'submissions', (select count(*) from public.submissions s join public.classes c on c.id = s.class_id where c.teacher_id = uid and s.status = 'done'),
    'cancelledSubmissions', (select count(*) from public.submissions s join public.classes c on c.id = s.class_id where c.teacher_id = uid and s.status = 'cancelled')
  ) into v_summary;

  -- Assigned topics in the last 7 days that are not ready or fail readiness checks.
  for rec in
    select distinct t.id, t.test as title, t.chude as subject, a.day
    from public.assignments a
    join public.classes c on c.id = a.class_id
    cross join lateral jsonb_array_elements(a.items) item
    join public.topics t on t.id = item->>'topicId'
    where c.teacher_id = uid
      and a.day >= today - 6
      and (not t.ready or not public.assignment_topic_ready(t.id))
    order by a.day desc, t.id
    limit 20
  loop
    v_issues := v_issues || jsonb_build_array(jsonb_build_object(
      'code', 'ASSIGNED_TOPIC_NOT_READY',
      'severity', 'error',
      'topicId', rec.id,
      'message', format('Bộ đề "%s" (%s) đang được giao ngày %s nhưng chưa sẵn sàng để học sinh làm bài.', rec.title, rec.subject, to_char(rec.day, 'DD/MM/YYYY')),
      'remediation', 'Mở bộ đề để kiểm tra đầy đủ câu hỏi, đáp án, ảnh và bật "Mở luyện tập".'
    ));
  end loop;

  -- Teacher-owned private topics with zero questions.
  for rec in
    select t.id, t.test as title, t.chude as subject
    from public.topics t
    where t.owner_id = uid
      and t.kind = 'teacher'
      and not exists(select 1 from public.questions q where q.topic_id = t.id)
    order by t.chude, t.test
    limit 20
  loop
    v_issues := v_issues || jsonb_build_array(jsonb_build_object(
      'code', 'TOPIC_NO_QUESTIONS',
      'severity', 'warning',
      'topicId', rec.id,
      'message', format('Bộ đề riêng "%s" (%s) chưa có câu hỏi nào.', rec.title, rec.subject),
      'remediation', 'Thêm câu hỏi trực tiếp hoặc dùng "Nhập từ Forms" để bổ sung câu hỏi.'
    ));
  end loop;

  -- Cancelled new submissions within 7 days that have no corresponding exam_log entries.
  for rec in
    select s.id as submission_id, s.topic_id, t.test as title, s.day, st.full_name
    from public.submissions s
    join public.classes c on c.id = s.class_id
    join public.students st on st.id = s.student_id
    join public.topics t on t.id = s.topic_id
    where c.teacher_id = uid
      and s.status = 'cancelled'
      and s.legacy_key is null
      and s.day >= today - 6
      and (s.attempt_id is null or not exists(select 1 from public.exam_log l where l.attempt_id = s.attempt_id))
    order by s.submitted_at desc
    limit 20
  loop
    v_issues := v_issues || jsonb_build_array(jsonb_build_object(
      'code', 'CANCELLED_WITHOUT_LOG',
      'severity', 'warning',
      'topicId', rec.topic_id,
      'message', format('Bài bị hủy của %s (%s, ngày %s) thiếu nhật ký vi phạm tương ứng.', rec.full_name, rec.title, to_char(rec.day, 'DD/MM/YYYY')),
      'remediation', 'Kiểm tra lại lịch sử vi phạm ở trang Theo dõi kết quả trước khi mở khóa.'
    ));
  end loop;

  return jsonb_build_object(
    'checkedAt', clock_timestamp(),
    'day', today,
    'summary', v_summary,
    'issues', v_issues
  );
end;
$$;

revoke all on function public.teacher_health_check(text) from public, anon, authenticated;
grant execute on function public.teacher_health_check(text) to service_role;

commit;
