import { randomUUID } from 'node:crypto';
import { performance } from 'node:perf_hooks';
import { Pool } from 'pg';
import { assertIsolatedTestDatabase } from '../../supabase/tests/api/helpers/testDb.ts';
import { randomToken, tokenHash } from '../../supabase/functions/_shared/session.ts';

const dbUrl = process.env.IC3_TEST_DATABASE_URL || '';
assertIsolatedTestDatabase(dbUrl);

const STUDENTS = 130;
const percentile = (values: number[], p: number) => {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const idx = Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1);
  return Math.round(sorted[idx] * 100) / 100;
};

const pool = new Pool({ connectionString: dbUrl, max: 16 });
let schoolId = '';
let teacherId = '';
let topicId = '';

try {
  schoolId = (await pool.query("insert into public.schools(name, require_pin) values('LoadTest130 School', false) returning id")).rows[0].id;
  teacherId = (await pool.query(
    "insert into public.users(school_id, username, password_hash, display_name, role, must_change_password) values($1, $2, 'unused', 'LoadTest Teacher', 'teacher', false) returning id",
    [schoolId, 'load-' + randomUUID()]
  )).rows[0].id;

  const classIds: string[] = [];
  for (let i = 0; i < 3; i++) {
    const cid = (await pool.query(
      "insert into public.classes(school_id, teacher_id, khoi, name, locked) values($1, $2, 4, $3, false) returning id",
      [schoolId, teacherId, `LT4.${i + 1}`]
    )).rows[0].id;
    classIds.push(cid);
  }

  topicId = 'lt-' + randomUUID();
  await pool.query(
    "insert into public.topics(id, khoi, chude, test, kind, owner_id, raw_total, ready) values($1, 4, 'LoadTest', 'Bài 130', 'teacher', $2, 2, true)",
    [topicId, teacherId]
  );
  await pool.query(
    `insert into public.questions(topic_id, position, qtype, body, options, answer, points, required)
     values
      ($1, 0, 'mc', 'Câu 1', '[{"text":"A"},{"text":"B"}]'::jsonb, '[0]'::jsonb, 1, true),
      ($1, 1, 'mc', 'Câu 2', '[{"text":"C"},{"text":"D"}]'::jsonb, '[1]'::jsonb, 1, true)`,
    [topicId]
  );

  const today = (await pool.query("select (clock_timestamp() at time zone 'Asia/Ho_Chi_Minh')::date::text as d")).rows[0].d;
  for (const cid of classIds) {
    await pool.query(
      "insert into public.assignments(class_id, day, task_no, items) values($1, $2::date, 1, $3::jsonb)",
      [cid, today, JSON.stringify([{ topicId, times: 1, thr: 500 }])]
    );
  }

  const students: { id: string; classId: string; tokenHash: string }[] = [];
  for (let i = 0; i < STUDENTS; i++) {
    const cid = classIds[i % classIds.length];
    const sid = (await pool.query(
      "insert into public.students(class_id, full_name, name_key) values($1, $2, $3) returning id",
      [cid, `Học sinh ${i + 1}`, `hs-${i + 1}`]
    )).rows[0].id;
    const hash = await tokenHash(randomToken());
    await pool.query(
      "insert into public.app_sessions(token_hash, kind, student_id, expires_at) values($1, 'student', $2, now() + interval '1 hour')",
      [hash, sid]
    );
    students.push({ id: sid, classId: cid, tokenHash: hash });
  }

  // 1. Concurrent start (130 students)
  const startTimes: number[] = [];
  const attempts: { student: typeof students[number]; attemptId: string; versionId: string }[] = [];
  await Promise.all(students.map(async st => {
    const t0 = performance.now();
    const reqId = randomUUID();
    const src = (await pool.query('select public.student_quiz_source($1, $2, false, $3) as v', [st.tokenHash, topicId, reqId])).rows[0].v;
    const started = (await pool.query('select public.student_start($1, $2, false, $3, $4) as v', [st.tokenHash, topicId, reqId, src.hash])).rows[0].v;
    startTimes.push(performance.now() - t0);
    attempts.push({ student: st, attemptId: started.attemptId, versionId: started.versionId });
  }));

  // 2. Concurrent draft saves (1 batched PUT per student simulating 30 local edits debounced)
  const draftTimes: number[] = [];
  await Promise.all(attempts.map(async item => {
    const t0 = performance.now();
    await pool.query(
      'select public.student_draft($1, $2, $3, $4::jsonb, 1)',
      [item.student.tokenHash, item.attemptId, topicId, JSON.stringify({})]
    );
    draftTimes.push(performance.now() - t0);
  }));

  // 3. Concurrent submit (130 students)
  const submitTimes: number[] = [];
  await Promise.all(attempts.map(async item => {
    const t0 = performance.now();
    await pool.query(
      "select public.student_submit($1, $2, $3, $4, '{}'::jsonb, 1000, '[]'::jsonb, '0')",
      [item.student.tokenHash, item.attemptId, topicId, item.versionId]
    );
    submitTimes.push(performance.now() - t0);
  }));

  const subCount = (await pool.query('select count(*)::int as n from public.submissions where topic_id = $1', [topicId])).rows[0].n;
  const verCount = (await pool.query('select count(*)::int as n from public.topic_versions where topic_id = $1', [topicId])).rows[0].n;

  const summary = {
    students: STUDENTS,
    submissionsRecorded: subCount,
    topicVersionsCreated: verCount,
    startMs: { p50: percentile(startTimes, 50), p95: percentile(startTimes, 95), max: percentile(startTimes, 100) },
    draftMs: { p50: percentile(draftTimes, 50), p95: percentile(draftTimes, 95), max: percentile(draftTimes, 100) },
    submitMs: { p50: percentile(submitTimes, 50), p95: percentile(submitTimes, 95), max: percentile(submitTimes, 100) }
  };
  console.log(JSON.stringify(summary, null, 2));
  if (subCount !== STUDENTS || verCount !== 1) {
    throw Error(`Unexpected integrity check: submissions=${subCount}, versions=${verCount}`);
  }
} finally {
  if (topicId) {
    await pool.query('delete from public.submissions where topic_id = $1', [topicId]);
    await pool.query('delete from public.drafts where attempt_id in (select id from public.attempts where topic_id = $1)', [topicId]);
    await pool.query('delete from public.attempts where topic_id = $1', [topicId]);
    await pool.query('delete from public.topic_versions where topic_id = $1', [topicId]);
    await pool.query('delete from public.topics where id = $1', [topicId]);
  }
  if (schoolId) {
    await pool.query('delete from public.app_sessions where student_id in (select id from public.students where class_id in (select id from public.classes where school_id = $1))', [schoolId]);
    await pool.query('delete from public.assignments where class_id in (select id from public.classes where school_id = $1)', [schoolId]);
    await pool.query('delete from public.resource_revisions where school_id = $1', [schoolId]);
    await pool.query('delete from public.classes where school_id = $1', [schoolId]);
    await pool.query('delete from public.users where school_id = $1', [schoolId]);
    await pool.query('delete from public.schools where id = $1', [schoolId]);
  }
  await pool.end();
}
