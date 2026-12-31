import type { Hono, Context } from 'hono';
import type { ApiConfig, ApiDb } from '../../_shared/db.ts';
import { requestSessionToken, tokenHash } from '../../_shared/session.ts';
import { ApiError } from './auth.ts';
import { gradeAttempt, type QuestionRow } from '../grading/grade.ts';
import { validDay } from './teacherInput.ts';
import { assertStartableQuestions } from '../grading/readiness.ts';
import { logSkip } from '../lib/log.ts';
import { validateStudentAnswers, type HotRegion } from '../../../../packages/shared/src/index.ts';
import type { PublicQuizQuestion, StudentAttempt, SubmissionResult, StudentReview } from '../../../../packages/shared/src/quiz.ts';

interface FullQuestion extends QuestionRow { body: string; image: string | null; required: boolean; contentHash: string }
interface Snapshot { topic: StudentAttempt['topic']; questions: FullQuestion[] }
interface PrivateAttempt extends Omit<StudentAttempt, 'questions' | 'topic'> { snapshot: Snapshot }

const uuid = (value: unknown): value is string => typeof value === 'string' && /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(value);
const record = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);

async function body(c: Context): Promise<Record<string, unknown>> {
  try {
    const reader = c.req.raw.body?.getReader(), chunks: Uint8Array[] = []; let size = 0;
    if (reader) while (true) {
      const { value, done } = await reader.read(); if (done) break;
      size += value.length; if (size > 262144) { await reader.cancel(); throw Error(); }
      chunks.push(value);
    }
    const bytes = new Uint8Array(size); let offset = 0;
    for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length; }
    const value = JSON.parse(new TextDecoder().decode(bytes) || '{}');
    if (!record(value)) throw Error();
    return value;
  } catch { throw new ApiError(400, 'Dữ liệu bài làm chưa hợp lệ.'); }
}

function ready(snapshot: Snapshot) {
  assertStartableQuestions(snapshot.questions);
}

function publicQuestions(snapshot: Snapshot, aiIds?: Set<string>): PublicQuizQuestion[] {
  return snapshot.questions.map(q => ({
    id: q.id,
    qtype: q.qtype,
    body: q.body,
    required: q.required,
    image: q.image,
    options: q.qtype === 'hot' ? [] : q.options.map((o, i) => ({ i, text: o.text, image: ((o as { image?: string | null }).image ?? null) })),
    rows: (q.qtype === 'grid' || q.qtype === 'match') ? (q.rows?.map((row, i) => ({ i, text: row.text })) ?? null) : null,
    ...(aiIds ? { ai: aiIds.has(q.id) } : {})
  }));
}

function checkAnswers(snapshot: Snapshot, value: unknown, complete: boolean, ctx: Record<string, unknown> = {}): asserts value is Record<string, unknown> {
  if (!record(value) || Object.keys(value).some(key => !snapshot.questions.some(q => q.id === key))) {
    logSkip('invalid_answer_keys', ctx);
    throw new ApiError(400, 'Đáp án có câu hỏi hoặc định dạng chưa hợp lệ.');
  }
  const result = validateStudentAnswers(snapshot.questions, value);
  if (result.invalidQuestionIds.length) {
    logSkip('invalid_answer_format', { ...ctx, invalidQuestionIds: result.invalidQuestionIds });
    throw new ApiError(400, 'Đáp án có lựa chọn chưa hợp lệ.');
  }
  if (complete && result.missingQuestionIds.length) {
    logSkip('missing_required_answers', { ...ctx, missingQuestionIds: result.missingQuestionIds });
    throw new ApiError(400, 'Em hãy trả lời đầy đủ các câu bắt buộc trước khi nộp.');
  }
}

export function registerStudentQuiz(app: Hono, { db }: { db: ApiDb; config: ApiConfig }) {
  async function auth(c: Context) {
    const token = requestSessionToken(c.req.raw); if (!token) throw new ApiError(401, 'Em cần đăng nhập lại.');
    const hash = await tokenHash(token), owner = c.req.header('X-Study-Owner');
    if (owner !== undefined) {
      if (owner.length > 100) throw new ApiError(400, 'Thông tin tài khoản chưa hợp lệ.');
      const actor = await db.rpc<{ kind: string; schoolId: string; id: string } | null>('auth_session', { p_token_hash: hash });
      if (actor?.kind !== 'student' || actor.schoolId + '/' + actor.id !== owner) {
        logSkip('study_owner_mismatch', { expectedOwner: owner });
        throw new ApiError(401, 'Tài khoản đã thay đổi. Em đăng nhập lại đúng tài khoản để tiếp tục bài đã lưu.');
      }
    }
    return hash;
  }
  async function rpc<T>(name: string, args: Record<string, unknown>): Promise<T> {
    const value = await db.rpc<T & { error?: string }>(name, args);
    if (value?.error) {
      logSkip('rpc_error_return', { rpc: name, error: value.error });
      throw Error(value.error);
    }
    return value;
  }
  const topic = (value: unknown) => { if (typeof value !== 'string' || !value || value.length > 200) throw new ApiError(400, 'Bộ đề chưa hợp lệ.'); return value; };
  const attempt = (value: unknown) => { if (!uuid(value)) throw new ApiError(400, 'Lượt làm bài chưa hợp lệ.'); return value.toLowerCase(); };

  app.get('/api/student/attempts/:attemptId/review', async c => {
    const hash = await auth(c), id = attempt(c.req.param('attemptId'));
    const value = await rpc<{ attemptId: string; versionId: string; day: string; seed: number; snapshot: Snapshot; answers: Record<string, unknown>; detail: { questionId: string; earned1000: number; max1000: number }[]; result: SubmissionResult }>('student_review', { p_token_hash: hash, p_attempt_id: id });
    const computed = gradeAttempt(value.snapshot.questions, value.answers).perQuestion;
    const grading = value.snapshot.questions.map(q => {
      const fallback = computed.find(mark => mark.questionId === q.id)!;
      const stored = value.detail?.find(mark => mark.questionId === q.id);
      const mark = stored && Number.isFinite(stored.earned1000) && Number.isFinite(stored.max1000) ? stored : fallback;
      if (q.qtype === 'hot') {
        return { questionId: q.id, correct: [], earned1000: mark.earned1000, max1000: mark.max1000, rows: null, region: q.answer as HotRegion };
      }
      const selected = Array.isArray(value.answers[q.id]) ? value.answers[q.id] as number[] : [];
      const rawMax = q.rows?.reduce((total, row) => total + row.points, 0) || 0;
      const isRowBased = q.qtype === 'grid' || q.qtype === 'match';
      return {
        questionId: q.id,
        correct: isRowBased ? [] : [...(q.answer as number[])],
        earned1000: mark.earned1000,
        max1000: mark.max1000,
        rows: isRowBased ? (q.rows || []).map((row, i) => {
          const index = q.options.findIndex(option => option.text === row.correct);
          const max = rawMax > 0 ? Math.round(row.points / rawMax * mark.max1000 * 10) / 10 : 0;
          return { i, correct: index < 0 ? null : index, earned1000: index >= 0 && selected[i] === index ? max : 0, max1000: max };
        }) : null
      };
    });
    return c.json({ attemptId: value.attemptId, versionId: value.versionId, day: value.day, seed: value.seed, topic: value.snapshot.topic, questions: publicQuestions(value.snapshot), answers: value.answers, grading, result: value.result } satisfies StudentReview);
  });

  app.get('/api/student/today', async c => c.json(await rpc('student_today', { p_token_hash: await auth(c) })));
  app.post('/api/student/tasks/:no/report', async c => {
    const hash = await auth(c), input = await body(c), no = Number(c.req.param('no'));
    if (!Number.isSafeInteger(no) || no < 1 || no > 2147483647 || input.machine !== undefined && (typeof input.machine !== 'string' || input.machine.length > 80) || input.expectedDay !== undefined && !validDay(input.expectedDay)) {
      throw new ApiError(400, 'Thông tin báo hoàn thành chưa hợp lệ.');
    }
    await rpc('student_report', { p_token_hash: hash, p_no: no, p_machine: typeof input.machine === 'string' ? (input.machine.trim() || '0') : '0', p_expected_day: input.expectedDay ?? null });
    return c.body(null, 204);
  });
  app.get('/api/student/topics', async c => c.json(await rpc('student_topics', { p_token_hash: await auth(c) })));
  app.post('/api/student/topics/:id/start', async c => {
    const hash = await auth(c), input = await body(c), topicId = topic(c.req.param('id'));
    if (input.fresh !== undefined && typeof input.fresh !== 'boolean') throw new ApiError(400, 'Lựa chọn bắt đầu lại chưa hợp lệ.');
    const requestId = attempt(input.requestId ?? crypto.randomUUID()), fresh = input.fresh === true;
    const source = await rpc<{ snapshot: Snapshot; hash: string }>('student_quiz_source', { p_token_hash: hash, p_topic_id: topicId, p_fresh: fresh, p_request_id: requestId });
    ready(source.snapshot);
    const result = await rpc<PrivateAttempt>('student_start', { p_token_hash: hash, p_topic_id: topicId, p_fresh: fresh, p_request_id: requestId, p_expected_hash: source.hash });
    let aiIds: Set<string> | undefined;
    let aiEnabled = false;
    try {
      const [available, policy] = await Promise.all([
        db.rpc<string[]>('ai_student_available_questions', { p_token_hash: hash, p_attempt_id: result.attemptId }),
        db.rpc<{ ai?: boolean } | null>('student_learning_policy', { p_token_hash: hash }).catch(() => null)
      ]);
      if (Array.isArray(available)) aiIds = new Set(available);
      aiEnabled = policy?.ai === true;
    } catch {
      aiIds = new Set();
    }
    const { snapshot, ...publicAttempt } = result;
    return c.json({ ...publicAttempt, aiEnabled, topic: snapshot.topic, questions: publicQuestions(snapshot, aiIds) } satisfies StudentAttempt);
  });
  app.put('/api/student/drafts/:id', async c => {
    const hash = await auth(c), input = await body(c), topicId = topic(c.req.param('id')), attemptId = attempt(input.attemptId);
    if (!Number.isSafeInteger(input.seq) || (input.seq as number) < 1) throw new ApiError(400, 'Thứ tự lưu nháp chưa hợp lệ.');
    const data = await rpc<{ snapshot: Snapshot; result?: SubmissionResult }>('student_attempt_data', { p_token_hash: hash, p_attempt_id: attemptId, p_topic_id: topicId });
    if (data.result) { logSkip('draft_on_finished_attempt', { topicId, attemptId }); throw Error('ATTEMPT_FINISHED'); }
    checkAnswers(data.snapshot, input.answers, false, { topicId, attemptId, route: 'draft' });
    await rpc('student_draft', { p_token_hash: hash, p_attempt_id: attemptId, p_topic_id: topicId, p_answers: input.answers, p_seq: input.seq });
    return c.body(null, 204);
  });
  app.post('/api/student/attempts', async c => {
    const hash = await auth(c), input = await body(c), attemptId = attempt(input.attemptId), topicId = topic(input.topicId);
    const data = await rpc<{ snapshot: Snapshot; versionId: string; result?: SubmissionResult }>('student_attempt_data', { p_token_hash: hash, p_attempt_id: attemptId, p_topic_id: topicId });
    if (data.result) {
      logSkip('submit_replay_already_done', { topicId, attemptId });
      return c.json(data.result);
    }
    checkAnswers(data.snapshot, input.answers, true, { topicId, attemptId, route: 'submit' });
    if (input.machine !== undefined && (typeof input.machine !== 'string' || input.machine.length > 80)) throw new ApiError(400, 'Số máy chưa hợp lệ.');
    const graded = gradeAttempt(data.snapshot.questions, input.answers);
    return c.json(await rpc<SubmissionResult>('student_submit', { p_token_hash: hash, p_attempt_id: attemptId, p_topic_id: topicId, p_version_id: data.versionId, p_answers: input.answers, p_score: graded.score, p_detail: graded.perQuestion, p_machine: typeof input.machine === 'string' ? (input.machine.trim() || '0') : '0' }));
  });
}
