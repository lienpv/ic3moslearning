-- Fix admin_database_reset for Supabase pg_safeupdate (DELETE requires WHERE clause)
-- and remove invalid headcount_notes.school_id reference.
begin;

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
    delete from public.exam_log where true; get diagnostics rc = row_count; del_sub := del_sub + rc;
    delete from public.exam_state where true; get diagnostics rc = row_count; del_sub := del_sub + rc;
    delete from public.drafts where true; get diagnostics rc = row_count; del_sub := del_sub + rc;
    delete from public.submissions where true; get diagnostics rc = row_count; del_sub := del_sub + rc;
    delete from public.attempts where true; get diagnostics rc = row_count; del_sub := del_sub + rc;
    delete from public.topic_versions where true; get diagnostics rc = row_count; del_sub := del_sub + rc;
    delete from public.task_reports where true; get diagnostics rc = row_count; del_sub := del_sub + rc;
  end if;

  -- 2. Assignments & task counters
  if do_assignments then
    applied := array_append(applied, 'assignments');
    delete from public.task_reports where true; get diagnostics rc = row_count; del_assn := del_assn + rc;
    delete from public.assignments where true; get diagnostics rc = row_count; del_assn := del_assn + rc;
    delete from public.assignment_counters where true; get diagnostics rc = row_count; del_assn := del_assn + rc;
  end if;

  -- 3. Attendance sessions, marks & write receipts
  if do_attendance then
    applied := array_append(applied, 'attendance');
    delete from public.attendance_write_receipts where true; get diagnostics rc = row_count; del_att := del_att + rc;
    delete from public.attendance_marks where true; get diagnostics rc = row_count; del_att := del_att + rc;
    delete from public.attendance_sessions where true; get diagnostics rc = row_count; del_att := del_att + rc;
  end if;

  -- 4. Timetables, period times & headcount notes
  if do_schedule_stats then
    applied := array_append(applied, 'schedule_stats');
    delete from public.timetable_versions where true; get diagnostics rc = row_count; del_sched := del_sched + rc;
    delete from public.school_period_times where true; get diagnostics rc = row_count; del_sched := del_sched + rc;
    delete from public.headcount_notes where true; get diagnostics rc = row_count; del_sched := del_sched + rc;
  end if;

  -- 5. AI explanations, usage, runs & jobs
  if do_ai_data then
    applied := array_append(applied, 'ai_data');
    delete from public.ai_jobs where true; get diagnostics rc = row_count; del_ai := del_ai + rc;
    delete from public.ai_runs where true; get diagnostics rc = row_count; del_ai := del_ai + rc;
    delete from public.ai_explanations where true; get diagnostics rc = row_count; del_ai := del_ai + rc;
    delete from public.ai_usage where true; get diagnostics rc = row_count; del_ai := del_ai + rc;
  end if;

  -- 6. Other sessions, login attempts, import/content receipts, legacy records
  if do_sessions_logs then
    applied := array_append(applied, 'sessions_logs');
    delete from public.app_sessions where token_hash <> p_token_hash; get diagnostics rc = row_count; del_sess := del_sess + rc;
    delete from public.login_attempts where true; get diagnostics rc = row_count; del_sess := del_sess + rc;
    delete from public.teacher_import_receipts where true; get diagnostics rc = row_count; del_sess := del_sess + rc;
    delete from public.teacher_content_receipts where true; get diagnostics rc = row_count; del_sess := del_sess + rc;
    delete from public.legacy_records where true; get diagnostics rc = row_count; del_sess := del_sess + rc;
  end if;

  -- 7. Students & classes (attempts/submissions/attendance already cleared above)
  if do_students_classes then
    applied := array_append(applied, 'students_classes');
    delete from public.app_sessions where kind = 'student';
    delete from public.enrollment_periods where true; get diagnostics rc = row_count; del_cls := del_cls + rc;
    delete from public.class_teachers where true; get diagnostics rc = row_count; del_cls := del_cls + rc;
    delete from public.students where true; get diagnostics rc = row_count; del_cls := del_cls + rc;
    delete from public.classes where true; get diagnostics rc = row_count; del_cls := del_cls + rc;
    delete from public.resource_revisions where resource_key like 'roster:%';
  end if;

  -- 8. Question bank hierarchy (programs, subjects, topics, questions)
  if do_question_bank then
    applied := array_append(applied, 'question_bank');
    delete from public.questions where true; get diagnostics rc = row_count; del_bank := del_bank + rc;
    delete from public.topics where true; get diagnostics rc = row_count; del_bank := del_bank + rc;
    delete from public.bank_subjects where true; get diagnostics rc = row_count; del_bank := del_bank + rc;
    delete from public.bank_programs where true; get diagnostics rc = row_count; del_bank := del_bank + rc;
    delete from public.teacher_content_receipts where true;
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

revoke all on function public.admin_database_reset(text, text[], text) from public, anon, authenticated;
grant execute on function public.admin_database_reset(text, text[], text) to service_role;

commit;
