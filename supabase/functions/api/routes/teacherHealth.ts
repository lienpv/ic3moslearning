import type { Context, Hono } from 'hono';
import type { ApiDb } from '../../_shared/db.ts';
import { requestSessionToken, tokenHash } from '../../_shared/session.ts';
import { ApiError } from './auth.ts';

export function registerTeacherHealth(app: Hono, { db }: { db: ApiDb }) {
  async function hash(c: Context) {
    const token = requestSessionToken(c.req.raw);
    if (!token) throw new ApiError(401, 'Bạn cần đăng nhập lại.');
    return tokenHash(token);
  }

  app.get('/api/teacher/health', async c => {
    const result = await db.rpc('teacher_health_check', { p_token_hash: await hash(c) });
    return c.json(result);
  });
}
