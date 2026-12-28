import type { Context, Hono } from 'hono';
import type { ApiConfig, ApiDb } from '../../_shared/db.ts';
import { requestSessionToken, tokenHash } from '../../_shared/session.ts';
import { ApiError } from './auth.ts';
import { readTeacherBody } from './teacherInput.ts';
import { processOneAiJob } from '../ai/jobs.ts';

const topicId = (v: unknown): v is string => typeof v === 'string' && v.length > 0 && v.length <= 200 && !/[\/\u0000-\u001f]/.test(v);

export function registerTeacherAi(app: Hono, { db, config, fetchFn }: { db: ApiDb; config: ApiConfig; fetchFn?: typeof fetch }) {
  async function hash(c: Context) {
    const token = requestSessionToken(c.req.raw);
    if (!token) throw new ApiError(401, 'Bạn cần đăng nhập lại.');
    return tokenHash(token);
  }

  app.get('/api/teacher/ai/settings', async c => {
    const result = await db.rpc('ai_teacher_settings', {
      p_token_hash: await hash(c),
      p_daily_limit: config.aiDailyLimit || 18
    });
    return c.json(result);
  });

  app.put('/api/teacher/ai/enabled', async c => {
    const token = await hash(c);
    const input = await readTeacherBody(c);
    if (typeof input.enabled !== 'boolean') throw new ApiError(400, 'Trạng thái AI chưa hợp lệ.');
    await db.rpc('teacher_settings_change', {
      p_token_hash: token,
      p_class_id: null,
      p_key: 'ai',
      p_enabled: input.enabled
    });
    return c.json(await db.rpc('ai_teacher_settings', {
      p_token_hash: token,
      p_daily_limit: config.aiDailyLimit || 18
    }));
  });

  app.get('/api/teacher/ai/topics', async c => {
    const khoiRaw = c.req.query('khoi');
    let khoi: number | null = null;
    if (khoiRaw !== undefined && khoiRaw !== '') {
      khoi = Number(khoiRaw);
      if (![3, 4, 5].includes(khoi)) throw new ApiError(400, 'Khối chưa hợp lệ.');
    }
    return c.json(await db.rpc('ai_teacher_topics', { p_token_hash: await hash(c), p_khoi: khoi }));
  });

  app.post('/api/teacher/ai/runs', async c => {
    const token = await hash(c);
    const input = await readTeacherBody(c);
    if (!topicId(input.topicId)) throw new ApiError(400, 'Mã bộ đề chưa hợp lệ.');
    if (!config.geminiKey) {
      throw new ApiError(400, 'Chưa cấu hình GEMINI_API_KEY trên máy chủ Supabase Edge Functions.', 'AI_NO_KEY');
    }
    const status = await db.rpc('ai_teacher_run_start', { p_token_hash: token, p_topic_id: input.topicId });
    return c.json(status, 202);
  });

  app.post('/api/teacher/ai/runs/:topicId/stop', async c => {
    const id = c.req.param('topicId');
    if (!topicId(id)) throw new ApiError(400, 'Mã bộ đề chưa hợp lệ.');
    return c.json(await db.rpc('ai_teacher_run_stop', { p_token_hash: await hash(c), p_topic_id: id }));
  });

  app.get('/api/teacher/ai/runs/:topicId', async c => {
    const id = c.req.param('topicId');
    if (!topicId(id)) throw new ApiError(400, 'Mã bộ đề chưa hợp lệ.');
    return c.json(await db.rpc('ai_teacher_run_status', { p_token_hash: await hash(c), p_topic_id: id }));
  });

  app.post('/api/teacher/ai/runs/:topicId/step', async c => {
    const id = c.req.param('topicId');
    if (!topicId(id)) throw new ApiError(400, 'Mã bộ đề chưa hợp lệ.');
    const token = await hash(c);
    await db.rpc('ai_teacher_run_status', { p_token_hash: token, p_topic_id: id });
    if (!config.geminiKey) {
      throw new ApiError(400, 'Chưa cấu hình GEMINI_API_KEY trên máy chủ Supabase Edge Functions.', 'AI_NO_KEY');
    }
    const step = await processOneAiJob({ db, config, fetchFn });
    const status = await db.rpc<Record<string, unknown>>('ai_teacher_run_status', { p_token_hash: token, p_topic_id: id });
    return c.json({ ...status, step });
  });
}
