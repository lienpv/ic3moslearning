-- Admin-only database summary & selective reset RPCs for clearing test/temp data safely.
begin;

create or replace function public.admin_database_summary(p_token_hash text)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
  a jsonb;
  admin_school uuid;
  v_submissions bigint;
  v_attempts bigint;
  v_drafts bigint;
  v_exam_logs bigint;
  v_exam_states bigint;
  v_task_reports bigint;
  v_assignments bigint;
  v_counters bigint;
  v_att_sessions bigint;
  v_att_marks bigint;
  v_att_receipts bigint;
  v_timetables bigint;
  v_period_times bigint;
  v_headcount_notes bigint;
  v_ai_explanations bigint;
  v_ai_usage bigint;
  v_ai_runs bigint;
  v_ai_jobs bigint;
  v_other_sessions bigint;
  v_login_attempts bigint;
  v_import_receipts bigint;
  v_content_receipts bigint;
  v_legacy_records bigint;
  v_classes bigint;
  v_students bigint;
  v_enrollment_periods bigint;
  v_class_teachers bigint;
  v_programs bigint;
  v_subjects bigint;
  v_topics bigint;
  v_questions bigint;
  v_teachers bigint;
  v_managers bigint;
  v_extra_schools bigint;
begin
  a := public.auth_session(p_token_hash);
  if a is null then raise exception 'UNAUTHENTICATED'; end if;
  if a->>'kind' <> 'teacher' or coalesce((a->>'mustChangePassword')::boolean, true) or a->>'role' <> 'admin' then
    raise exception 'FORBIDDEN';
  end if;
  admin_school := (a->>'schoolId')::uuid;

  select count(*) into v_submissions from public.submissions;
  select count(*) into v_attempts from public.attempts;
  select count(*) into v_drafts from public.drafts;
  select count(*) into v_exam_logs from public.exam_log;
  select count(*) into v_exam_states from public.exam_state;
  select count(*) into v_task_reports from public.task_reports;

  select count(*) into v_assignments from public.assignments;
  select count(*) into v_counters from public.assignment_counters;

  select count(*) into v_att_sessions from public.attendance_sessions;
  select count(*) into v_att_marks from public.attendance_marks;
  select count(*) into v_att_receipts from public.attendance_write_receipts;

  select count(*) into v_timetables from public.timetable_versions;
  select count(*) into v_period_times from public.school_period_times;
  select count(*) into v_headcount_notes from public.headcount_notes;

  select count(*) into v_ai_explanations from public.ai_explanations;
  select count(*) into v_ai_usage from public.ai_usage;
  select count(*) into v_ai_runs from public.ai_runs;
  select count(*) into v_ai_jobs from public.ai_jobs;

  select count(*) into v_other_sessions from public.app_sessions where token_hash <> p_token_hash;
  select count(*) into v_login_attempts from public.login_attempts;
  select count(*) into v_import_receipts from public.teacher_import_receipts;
  select count(*) into v_content_receipts from public.teacher_content_receipts;
  select count(*) into v_legacy_records from public.legacy_records;

  select count(*) into v_classes from public.classes;
  select count(*) into v_students from public.students;
  select count(*) into v_enrollment_periods from public.enrollment_periods;
  select count(*) into v_class_teachers from public.class_teachers;

  select count(*) into v_programs from public.bank_programs;
  select count(*) into v_subjects from public.bank_subjects;
  select count(*) into v_topics from public.topics;
  select count(*) into v_questions from public.questions;

  select count(*) into v_teachers from public.users where role = 'teacher';
  select count(*) into v_managers from public.users where role = 'manager';

  select count(*) into v_extra_schools from public.schools where id <> admin_school;

  return jsonb_build_object(
    'submissions_attempts', jsonb_build_object(
      'submissions', v_submissions,
      'attempts', v_attempts,
      'drafts', v_drafts,
      'examLogs', v_exam_logs,
      'examStates', v_exam_states,
      'taskReports', v_task_reports,
      'total', v_submissions + v_attempts + v_drafts + v_exam_logs + v_exam_states + v_task_reports
    ),
    'assignments', jsonb_build_object(
      'assignments', v_assignments,
      'taskReports', v_task_reports,
      'counters', v_counters,
      'total', v_assignments + v_task_reports + v_counters
    ),
    'attendance', jsonb_build_object(
      'sessions', v_att_sessions,
      'marks', v_att_marks,
      'receipts', v_att_receipts,
      'total', v_att_sessions + v_att_marks + v_att_receipts
    ),
    'schedule_stats', jsonb_build_object(
      'timetables', v_timetables,
      'periodTimes', v_period_times,
      'headcountNotes', v_headcount_notes,
      'total', v_timetables + v_period_times + v_headcount_notes
    ),
    'ai_data', jsonb_build_object(
      'explanations', v_ai_explanations,
      'usage', v_ai_usage,
      'runs', v_ai_runs,
      'jobs', v_ai_jobs,
      'total', v_ai_explanations + v_ai_usage + v_ai_runs + v_ai_jobs
    ),
    'sessions_logs', jsonb_build_object(
      'otherSessions', v_other_sessions,
      'loginAttempts', v_login_attempts,
      'importReceipts', v_import_receipts,
      'contentReceipts', v_content_receipts,
      'legacyRecords', v_legacy_records,
      'total', v_other_sessions + v_login_attempts + v_import_receipts + v_content_receipts + v_legacy_records
    ),
    'students_classes', jsonb_build_object(
      'classes', v_classes,
      'students', v_students,
      'enrollmentPeriods', v_enrollment_periods,
      'classTeachers', v_class_teachers,
      'total', v_classes + v_students + v_enrollment_periods + v_class_teachers
    ),
    'question_bank', jsonb_build_object(
      'programs', v_programs,
      'subjects', v_subjects,
      'topics', v_topics,
      'questions', v_questions,
      'total', v_programs + v_subjects + v_topics + v_questions
    ),
    'teachers', jsonb_build_object(
      'teachers', v_teachers,
      'managers', v_managers,
      'total', v_teachers + v_managers
    ),
    'schools_extra', jsonb_build_object(
      'extraSchools', v_extra_schools,
      'total', v_extra_schools
    )
  );
end $$;

create or replace function public.admin_database_reset(
  p_token_hash text,
  p_targets text[],
  p_confirm text
)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  a jsonb;
  uid uuid;
  admin_school uuid;
  allowed text[] := array[
    'submissions_attempts',
    'assignments',
    'attendance',
    'schedule_stats',
    'ai_data',
    'sessions_logs',
    'students_classes',
    'question_bank',
    'teachers',
    'schools_extra'
  ];
  t text;
  do_students_classes boolean;
  do_question_bank boolean;
  do_teachers boolean;
  do_schools_extra boolean;
  do_submissions boolean;
  do_assignments boolean;
  do_attendance boolean;
  do_schedule_stats boolean;
  do_ai_data boolean;
  do_sessions_logs boolean;
  applied text[] := '{}'::text[];
  rc bigint;
  del_sub bigint := 0;
  del_assn bigint := 0;
  del_att bigint := 0;
  del_sched bigint := 0;
  del_ai bigint := 0;
  del_sess bigint := 0;
  del_cls bigint := 0;
  del_bank bigint := 0;
  del_teachers bigint := 0;
  del_schools bigint := 0;
  skipped_schools bigint := 0;
  dup record;
  sch record;
begin
  a := public.auth_session(p_token_hash);
  if a is null then raise exception 'UNAUTHENTICATED'; end if;
  if a->>'kind' <> 'teacher' or coalesce((a->>'mustChangePassword')::boolean, true) or a->>'role' <> 'admin' then
    raise exception 'FORBIDDEN';
  end if;
  uid := (a->>'id')::uuid;
  admin_school := (a->>'schoolId')::uuid;

  if p_confirm is distinct from 'RESET' then
    raise exception 'INVALID_INPUT';
  end if;
  if p_targets is null or cardinality(p_targets) < 1 then
    raise exception 'INVALID_INPUT';
  end if;
  foreach t in array p_targets loop
    if t is null or not (t = any(allowed)) then
      raise exception 'INVALID_INPUT';
    end if;
  end loop;

  do_students_classes := 'students_classes' = any(p_targets);
  do_question_bank := 'question_bank' = any(p_targets);
  do_teachers := 'teachers' = any(p_targets);
  do_schools_extra := 'schools_extra' = any(p_targets);
  do_submissions := ('submissions_attempts' = any(p_targets)) or do_students_classes or do_question_bank;
  do_assignments := ('assignments' = any(p_targets)) or do_students_classes or do_question_bank;
  do_attendance := ('attendance' = any(p_targets)) or do_students_classes;
  do_schedule_stats := 'schedule_stats' = any(p_targets);
  do_ai_data := ('ai_data' = any(p_targets)) or do_question_bank;
  do_sessions_logs := 'sessions_logs' = any(p_targets);

  -- 1. Submissions, attempts, drafts, exam logs/states, task reports
  if do_submissions then
    applied := array_append(applied, 'submissions_attempts');
    delete from public.exam_log; get diagnostics rc = row_count; del_sub := del_sub + rc;
    delete from public.exam_state; get diagnostics rc = row_count; del_sub := del_sub + rc;
    delete from public.drafts; get diagnostics rc = row_count; del_sub := del_sub + rc;
    delete from public.submissions; get diagnostics rc = row_count; del_sub := del_sub + rc;
    delete from public.attempts; get diagnostics rc = row_count; del_sub := del_sub + rc;
    delete from public.topic_versions; get diagnostics rc = row_count; del_sub := del_sub + rc;
    delete from public.task_reports; get diagnostics rc = row_count; del_sub := del_sub + rc;
  end if;

  -- 2. Assignments & task counters
  if do_assignments then
    applied := array_append(applied, 'assignments');
    delete from public.task_reports; get diagnostics rc = row_count; del_assn := del_assn + rc;
    delete from public.assignments; get diagnostics rc = row_count; del_assn := del_assn + rc;
    delete from public.assignment_counters; get diagnostics rc = row_count; del_assn := del_assn + rc;
  end if;

  -- 3. Attendance sessions, marks & write receipts
  if do_attendance then
    applied := array_append(applied, 'attendance');
    delete from public.attendance_write_receipts; get diagnostics rc = row_count; del_att := del_att + rc;
    delete from public.attendance_marks; get diagnostics rc = row_count; del_att := del_att + rc;
    delete from public.attendance_sessions; get diagnostics rc = row_count; del_att := del_att + rc;
  end if;

  -- 4. Timetables, period times & headcount notes
  if do_schedule_stats then
    applied := array_append(applied, 'schedule_stats');
    delete from public.timetable_versions; get diagnostics rc = row_count; del_sched := del_sched + rc;
    delete from public.school_period_times; get diagnostics rc = row_count; del_sched := del_sched + rc;
    delete from public.headcount_notes; get diagnostics rc = row_count; del_sched := del_sched + rc;
  end if;

  -- 5. AI explanations, usage, runs & jobs
  if do_ai_data then
    applied := array_append(applied, 'ai_data');
    delete from public.ai_jobs; get diagnostics rc = row_count; del_ai := del_ai + rc;
    delete from public.ai_runs; get diagnostics rc = row_count; del_ai := del_ai + rc;
    delete from public.ai_explanations; get diagnostics rc = row_count; del_ai := del_ai + rc;
    delete from public.ai_usage; get diagnostics rc = row_count; del_ai := del_ai + rc;
  end if;

  -- 6. Other sessions, login attempts, import/content receipts, legacy records
  if do_sessions_logs then
    applied := array_append(applied, 'sessions_logs');
    delete from public.app_sessions where token_hash <> p_token_hash; get diagnostics rc = row_count; del_sess := del_sess + rc;
    delete from public.login_attempts; get diagnostics rc = row_count; del_sess := del_sess + rc;
    delete from public.teacher_import_receipts; get diagnostics rc = row_count; del_sess := del_sess + rc;
    delete from public.teacher_content_receipts; get diagnostics rc = row_count; del_sess := del_sess + rc;
    delete from public.legacy_records; get diagnostics rc = row_count; del_sess := del_sess + rc;
  end if;

  -- 7. Students & classes (attempts/submissions/attendance already cleared above)
  if do_students_classes then
    applied := array_append(applied, 'students_classes');
    delete from public.app_sessions where kind = 'student';
    delete from public.enrollment_periods; get diagnostics rc = row_count; del_cls := del_cls + rc;
    delete from public.class_teachers; get diagnostics rc = row_count; del_cls := del_cls + rc;
    delete from public.students; get diagnostics rc = row_count; del_cls := del_cls + rc;
    delete from public.classes; get diagnostics rc = row_count; del_cls := del_cls + rc;
    delete from public.resource_revisions where resource_key like 'roster:%';
  end if;

  -- 8. Question bank hierarchy (programs, subjects, topics, questions)
  if do_question_bank then
    applied := array_append(applied, 'question_bank');
    delete from public.questions; get diagnostics rc = row_count; del_bank := del_bank + rc;
    delete from public.topics; get diagnostics rc = row_count; del_bank := del_bank + rc;
    delete from public.bank_subjects; get diagnostics rc = row_count; del_bank := del_bank + rc;
    delete from public.bank_programs; get diagnostics rc = row_count; del_bank := del_bank + rc;
    delete from public.teacher_content_receipts;
  end if;

  -- 9. Non-admin teachers & managers
  if do_teachers then
    applied := array_append(applied, 'teachers');
    delete from public.app_sessions where user_id in (select id from public.users where role <> 'admin');
    delete from public.timetable_versions where owner_id in (select id from public.users where role <> 'admin');
    delete from public.teacher_import_receipts where teacher_id in (select id from public.users where role <> 'admin');
    delete from public.teacher_content_receipts where teacher_id in (select id from public.users where role <> 'admin');
    delete from public.class_teachers where teacher_id in (select id from public.users where role <> 'admin');
    delete from public.user_schools where user_id in (select id from public.users where role <> 'admin');

    -- Reassign any remaining classes to current admin so FK stays valid
    insert into public.user_schools(user_id, school_id)
    select distinct uid, c.school_id
    from public.classes c
    where c.teacher_id in (select id from public.users where role <> 'admin')
    on conflict do nothing;

    update public.classes
    set teacher_id = uid
    where teacher_id in (select id from public.users where role <> 'admin');

    insert into public.class_teachers(class_id, teacher_id, assignment_role, subject_name, is_primary)
    select c.id, uid, 'homeroom', '', true
    from public.classes c
    where not exists(
      select 1 from public.class_teachers ct
      where ct.class_id = c.id and ct.assignment_role = 'homeroom'
    );

    -- Resolve potential unique index collision before reassigning bank_subjects to admin
    for dup in
      select bs.id, bs.title
      from public.bank_subjects bs
      where bs.owner_id in (select id from public.users where role <> 'admin')
        and exists(
          select 1 from public.bank_subjects existing
          where existing.id <> bs.id
            and existing.program_id = bs.program_id
            and (existing.owner_id = uid or existing.owner_id in (select id from public.users where role <> 'admin'))
            and lower(btrim(existing.title)) = lower(btrim(bs.title))
            and (existing.owner_id = uid or existing.id < bs.id)
        )
    loop
      update public.bank_subjects
      set title = left(dup.title, 110) || ' [' || left(dup.id::text, 6) || ']'
      where id = dup.id;
    end loop;

    update public.bank_subjects
    set owner_id = uid
    where owner_id in (select id from public.users where role <> 'admin');

    -- Resolve potential unique index collision before reassigning bank_programs to admin
    for dup in
      select bp.id, bp.title
      from public.bank_programs bp
      where bp.owner_id in (select id from public.users where role <> 'admin')
        and exists(
          select 1 from public.bank_programs existing
          where existing.id <> bp.id
            and (existing.owner_id = uid or existing.owner_id in (select id from public.users where role <> 'admin'))
            and existing.grade = bp.grade
            and lower(btrim(existing.title)) = lower(btrim(bp.title))
            and (existing.owner_id = uid or existing.id < bp.id)
        )
    loop
      update public.bank_programs
      set title = left(dup.title, 150) || ' [' || left(dup.id::text, 6) || ']'
      where id = dup.id;
    end loop;

    update public.bank_programs
    set owner_id = uid
    where owner_id in (select id from public.users where role <> 'admin');

    update public.topics
    set owner_id = uid
    where owner_id in (select id from public.users where role <> 'admin');

    update public.ai_runs
    set started_by = null
    where started_by in (select id from public.users where role <> 'admin');

    delete from public.users where role <> 'admin';
    get diagnostics del_teachers = row_count;
  end if;

  -- 10. Extra schools & branches (never delete the current admin's home school)
  if do_schools_extra then
    applied := array_append(applied, 'schools_extra');
    for sch in
      select id from public.schools
      where id <> admin_school
      order by (parent_id is null), id
    loop
      if exists(select 1 from public.schools where parent_id = sch.id)
        or exists(select 1 from public.users where school_id = sch.id)
        or exists(
          select 1 from public.user_schools us
          join public.users u on u.id = us.user_id
          where us.school_id = sch.id and u.role <> 'admin'
        )
        or exists(select 1 from public.classes where school_id = sch.id)
        or exists(select 1 from public.bank_programs where scope_school_id = sch.id)
        or exists(select 1 from public.bank_subjects where scope_school_id = sch.id)
        or exists(select 1 from public.topics where bank_scope_school_id = sch.id)
      then
        skipped_schools := skipped_schools + 1;
      else
        delete from public.user_schools where school_id = sch.id;
        delete from public.resource_revisions where school_id = sch.id;
        delete from public.legacy_records where school_id = sch.id;
        delete from public.school_period_times where school_id = sch.id;
        delete from public.headcount_notes where school_id = sch.id;
        delete from public.exam_settings where school_id = sch.id;
        delete from public.schools where id = sch.id;
        del_schools := del_schools + 1;
      end if;
    end loop;
  end if;

  return jsonb_build_object(
    'ok', true,
    'appliedTargets', to_jsonb(applied),
    'deleted', jsonb_build_object(
      'submissions_attempts', del_sub,
      'assignments', del_assn,
      'attendance', del_att,
      'schedule_stats', del_sched,
      'ai_data', del_ai,
      'sessions_logs', del_sess,
      'students_classes', del_cls,
      'question_bank', del_bank,
      'teachers', del_teachers,
      'schools_extra', del_schools
    ),
    'skippedSchools', skipped_schools,
    'summary', public.admin_database_summary(p_token_hash)
  );
end $$;

revoke all on function public.admin_database_summary(text) from public, anon, authenticated;
grant execute on function public.admin_database_summary(text) to service_role;
revoke all on function public.admin_database_reset(text, text[], text) from public, anon, authenticated;
grant execute on function public.admin_database_reset(text, text[], text) to service_role;

commit;
