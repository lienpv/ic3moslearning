import type { Context, Hono } from 'hono';
import type { ApiDb } from '../../_shared/db.ts';
import { requestSessionToken, tokenHash } from '../../_shared/session.ts';
import { ApiError } from './auth.ts';
import { readTeacherBody } from './teacherInput.ts';

const ALLOWED_TARGETS = [
  'submissions_attempts',
  'assignments',
  'attendance',
  'schedule_stats',
  'ai_data',
  'sessions_logs',
  'students_classes',
  'question_bank',
  'teachers',
  'schools_extra',
] as const;

export function registerAdminDatabase(app: Hono, { db }: { db: ApiDb }) {
  async function hash(c: Context) {
    const token = requestSessionToken(c.req.raw);
    if (!token) throw new ApiError(401, 'Bạn cần đăng nhập lại.');
    return tokenHash(token);
  }

  app.get('/api/teacher/admin/database/summary', async c => {
    return c.json(await db.rpc('admin_database_summary', { p_token_hash: await hash(c) }));
  });

  app.post('/api/teacher/admin/database/reset', async c => {
    const input = await readTeacherBody(c);
    const rawTargets = input.targets;
    if (
      !Array.isArray(rawTargets) ||
      rawTargets.length < 1 ||
      rawTargets.length > ALLOWED_TARGETS.length ||
      !rawTargets.every(t => typeof t === 'string' && (ALLOWED_TARGETS as readonly string[]).includes(t))
    ) {
      throw new ApiError(400, 'Hãy chọn ít nhất 1 loại dữ liệu hợp lệ cần reset.');
    }
    if (input.confirm !== 'RESET') {
      throw new ApiError(400, 'Vui lòng nhập chính xác chữ RESET để xác nhận.');
    }
    const targets = [...new Set(rawTargets as string[])];
    return c.json(
      await db.rpc('admin_database_reset', {
        p_token_hash: await hash(c),
        p_targets: targets,
        p_confirm: 'RESET',
      }),
    );
  });
}
