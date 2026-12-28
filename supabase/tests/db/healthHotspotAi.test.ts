import { afterAll, beforeAll, expect, it } from 'vitest';
import { localTestPool } from '../api/helpers/testDb';
import { randomToken, tokenHash } from '../../functions/_shared/session';

const pool = localTestPool();
let schoolId = '';
let teacherId = '';
let classId = '';
let studentId = '';
let teacherHash = '';
let studentHash = '';
let emptyTopicId = '';
let hotTopicId = '';

beforeAll(async () => {
  schoolId = (await pool.query("insert into public.schools(name, ai_enabled, exam_enabled, require_pin) values('Synthetic Health+Hot+AI', true, false, false) returning id")).rows[0].id;
  teacherId = (await pool.query("insert into public.users(school_id, username, password_hash, display_name, role, must_change_password) values($1, $2, 'unused', 'Teacher', 'teacher', false) returning id", [schoolId, 'hha-' + crypto.randomUUID()])).rows[0].id;
  classId = (await pool.query("insert into public.classes(school_id, teacher_id, khoi, name, locked) values($1, $2, 4, 'H4.1', false) returning id", [schoolId, teacherId])).rows[0].id;
  studentId = (await pool.query("insert into public.students(class_id, full_name, name_key) values($1, 'HS Thu', 'hs-thu') returning id", [classId])).rows[0].id;
  teacherHash = await tokenHash(randomToken());
  studentHash = await tokenHash(randomToken());
  await pool.query("insert into public.app_sessions(token_hash, kind, user_id, expires_at) values($1, 'teacher', $2, now() + interval '1 hour')", [teacherHash, teacherId]);
  await pool.query("insert into public.app_sessions(token_hash, kind, student_id, expires_at) values($1, 'student', $2, now() + interval '1 hour')", [studentHash, studentId]);
  emptyTopicId = 'hha-empty-' + crypto.randomUUID();
  hotTopicId = 'hha-hot-' + crypto.randomUUID();
  await pool.query("insert into public.topics(id, khoi, chude, test, kind, owner_id, raw_total, ready) values($1, 4, 'Chủ đề', 'Đề rỗng', 'teacher', $2, 0, false)", [emptyTopicId, teacherId]);
  await pool.query("insert into public.topics(id, khoi, chude, test, kind, owner_id, raw_total, ready) values($1, 4, 'Chủ đề', 'Đề bấm hình', 'teacher', $2, 0, false)", [hotTopicId, teacherId]);
});

afterAll(async () => {
  if (schoolId) {
    await pool.query("delete from storage.objects where bucket_id = 'ic3-quiz-media' and name like $1", [`teacher/${teacherId}/%`]);
    await pool.query('delete from public.attempts where class_id = $1', [classId]);
    await pool.query('delete from public.topic_versions where topic_id in ($1, $2)', [emptyTopicId, hotTopicId]);
    await pool.query('delete from public.topics where id in ($1, $2)', [emptyTopicId, hotTopicId]);
    await pool.query('delete from public.app_sessions where token_hash in ($1, $2)', [teacherHash, studentHash]);
    await pool.query('delete from public.assignments where class_id = $1', [classId]);
    await pool.query('delete from public.resource_revisions where school_id = $1', [schoolId]);
    await pool.query('delete from public.classes where school_id = $1', [schoolId]);
    await pool.query('delete from public.users where school_id = $1', [schoolId]);
    await pool.query('delete from public.schools where id = $1', [schoolId]);
  }
  await pool.end();
});

it('enforces RLS on AI tables and revokes public/anon/authenticated execute on new RPCs', async () => {
  const rls = await pool.query<{ relname: string; relrowsecurity: boolean }>(
    "select relname, relrowsecurity from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and relname in ('ai_explanations', 'ai_usage', 'ai_runs', 'ai_jobs') order by relname"
  );
  expect(rls.rows).toHaveLength(4);
  expect(rls.rows.every(r => r.relrowsecurity)).toBe(true);

  const fns = [
    'public.teacher_health_check(text)',
    'public.valid_hot_region(jsonb)',
    'public.ai_teacher_run_start(text,text)',
    'public.ai_worker_claim(integer)',
    'public.ai_student_explanation(text,uuid,uuid)'
  ];
  for (const sig of fns) {
    const anonExec = (await pool.query("select has_function_privilege('anon', $1, 'EXECUTE') as ok", [sig])).rows[0].ok;
    const authExec = (await pool.query("select has_function_privilege('authenticated', $1, 'EXECUTE') as ok", [sig])).rows[0].ok;
    expect(anonExec).toBe(false);
    expect(authExec).toBe(false);
  }
});

it('reports teacher health summary and flags empty teacher topics', async () => {
  const health = (await pool.query('select public.teacher_health_check($1) as v', [teacherHash])).rows[0].v;
  expect(health.summary.classes).toBe(1);
  expect(health.summary.students).toBe(1);
  expect(health.issues.some((i: { code: string; topicId: string }) => i.code === 'TOPIC_NO_QUESTIONS' && i.topicId === emptyTopicId)).toBe(true);
});

it('validates hotspot question regions via teacher_question_create and SQL helper', async () => {
  expect((await pool.query("select public.valid_hot_region('{\"x\":10,\"y\":20,\"w\":30,\"h\":40}'::jsonb) as ok")).rows[0].ok).toBe(true);
  expect((await pool.query("select public.valid_hot_region('{\"x\":80,\"y\":20,\"w\":30,\"h\":10}'::jsonb) as ok")).rows[0].ok).toBe(false);

  const mediaPath = `teacher/${teacherId}/${'b'.repeat(64)}`;
  await pool.query("insert into storage.objects(bucket_id, name) values('ic3-quiz-media', $1) on conflict do nothing", [mediaPath]);
  const created = (await pool.query(
    'select public.teacher_question_create($1, $2, 1, $3, $4, $5::jsonb) as v',
    [
      teacherHash,
      hotTopicId,
      crypto.randomUUID(),
      'c'.repeat(64),
      JSON.stringify({ qtype: 'hot', body: 'Bấm vào nút Lưu', image: mediaPath, options: [], answer: { x: 10, y: 20, w: 30, h: 40 }, points: 10, required: true })
    ]
  )).rows[0].v;
  expect(created.id).toBeTruthy();

  await pool.query('update public.topics set ready = true where id = $1', [hotTopicId]);
  expect((await pool.query('select public.assignment_topic_ready($1) as ok', [hotTopicId])).rows[0].ok).toBe(true);
});

it('runs full AI queue lifecycle, blocks stale version, and enforces exam AI_LOCKED', async () => {
  const qid = (await pool.query(
    "select id from public.questions where topic_id = $1 limit 1",
    [hotTopicId]
  )).rows[0].id;
  const startRun = (await pool.query('select public.ai_teacher_run_start($1, $2) as v', [teacherHash, hotTopicId])).rows[0].v;
  expect(startRun.state).toBe('running');

  const claim = (await pool.query('select public.ai_worker_claim(100) as v')).rows[0].v;
  expect(claim.claimed).toBe(true);
  expect(claim.questionId).toBe(qid);

  const stale = (await pool.query("select public.ai_worker_complete($1, 'deadbeef', 's', 'd', 'a', 'm') as v", [qid])).rows[0].v;
  expect(stale.saved).toBe(false);
  expect(stale.reason).toBe('stale_version');

  const saved = (await pool.query("select public.ai_worker_complete($1, $2, 'Gợi ý ngắn', 'Chi tiết', 'Vùng xanh', 'gemini-2.5-flash') as v", [qid, claim.versionHash])).rows[0].v;
  expect(saved.saved).toBe(true);

  const today = (await pool.query("select (clock_timestamp() at time zone 'Asia/Ho_Chi_Minh')::date::text as d")).rows[0].d;
  await pool.query("insert into public.assignments(class_id, day, task_no, items) values($1, $2::date, 1, $3::jsonb)", [classId, today, JSON.stringify([{ topicId: hotTopicId, times: 1, thr: 500 }])]);
  const reqId = crypto.randomUUID();
  const src = (await pool.query('select public.student_quiz_source($1, $2, false, $3) as v', [studentHash, hotTopicId, reqId])).rows[0].v;
  const attempt = (await pool.query('select public.student_start($1, $2, false, $3, $4) as v', [studentHash, hotTopicId, reqId, src.hash])).rows[0].v;

  const avail = (await pool.query('select public.ai_student_available_questions($1, $2) as v', [studentHash, attempt.attemptId])).rows[0].v;
  expect(avail).toEqual([qid]);

  const exp = (await pool.query('select public.ai_student_explanation($1, $2, $3) as v', [studentHash, qid, attempt.attemptId])).rows[0].v;
  expect(exp).toEqual({ summary: 'Gợi ý ngắn', detail: 'Chi tiết', answer: 'Vùng xanh' });

  // Exam mode enabled immediately blocks AI API with AI_LOCKED.
  await pool.query('update public.schools set exam_enabled = true where id = $1', [schoolId]);
  await expect(pool.query('select public.ai_student_explanation($1, $2, $3)', [studentHash, qid, attempt.attemptId])).rejects.toMatchObject({ message: 'AI_LOCKED' });
  expect((await pool.query('select public.ai_student_available_questions($1, $2) as v', [studentHash, attempt.attemptId])).rows[0].v).toEqual([]);
});
