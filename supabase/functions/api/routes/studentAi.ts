import type { Context, Hono } from 'hono';
import type { ApiDb } from '../../_shared/db.ts';
import { requestSessionToken, tokenHash } from '../../_shared/session.ts';
import { ApiError } from './auth.ts';

const uuid = (v: unknown): v is string => typeof v === 'string' && /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(v);

export function registerStudentAi(app: Hono, { db }: { db: ApiDb }) {
  async function hash(c: Context) {
    const token = requestSessionToken(c.req.raw);
    if (!token) throw new ApiError(401, 'Em cần đăng nhập lại.');
    return tokenHash(token);
  }

  app.get('/api/student/questions/:questionId/ai', async c => {
    const qid = c.req.param('questionId');
    const attemptId = c.req.query('attemptId');
    if (!uuid(qid) || !uuid(attemptId)) {
      throw new ApiError(400, 'Thông tin câu hỏi hoặc lượt làm chưa hợp lệ.');
    }
    const result = await db.rpc('ai_student_explanation', {
      p_token_hash: await hash(c),
      p_question_id: qid.toLowerCase(),
      p_attempt_id: attemptId.toLowerCase()
    });
    return c.json(result);
  });
}
