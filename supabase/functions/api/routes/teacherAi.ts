import type { Context, Hono } from 'hono';
import type { ApiConfig, ApiDb } from '../../_shared/db.ts';
import { requestSessionToken, tokenHash } from '../../_shared/session.ts';
import { decryptSecret, encryptSecret, maskApiKey, validateGeminiApiKey } from '../../_shared/secretBox.ts';
import { ApiError } from './auth.ts';
import { readTeacherBody } from './teacherInput.ts';
import { processOneAiJob } from '../ai/jobs.ts';
import { DEFAULT_GEMINI_MODEL, GeminiError, probeGeminiKey } from '../ai/gemini.ts';

interface AiKeySlot {
  configured: boolean;
  hint: string | null;
  updatedAt: string | null;
}

interface AiKeyStatusRow {
  isAdmin: boolean;
  personal: AiKeySlot;
  global: AiKeySlot;
}

function buildKeyConfig(status: AiKeyStatusRow, envConfigured: boolean) {
  const activeSource: 'personal' | 'global' | 'env' | 'none' = status.personal.configured
    ? 'personal'
    : status.global.configured
      ? 'global'
      : envConfigured
        ? 'env'
        : 'none';
  return { ...status, envConfigured, activeSource };
}

const topicId = (v: unknown): v is string => typeof v === 'string' && v.length > 0 && v.length <= 200 && !/[\/\u0000-\u001f]/.test(v);

export function registerTeacherAi(app: Hono, { db, config, fetchFn }: { db: ApiDb; config: ApiConfig; fetchFn?: typeof fetch }) {
  const minIntervalMs = Math.max(13000, config.aiMinIntervalMs || 15000);
  let stepBusy = false;
  let lastGeminiCallAt = 0;

  async function hash(c: Context) {
    const token = requestSessionToken(c.req.raw);
    if (!token) throw new ApiError(401, 'Bạn cần đăng nhập lại.');
    return tokenHash(token);
  }

  async function resolveActorApiKey(token: string): Promise<string | null> {
    const row = await db.rpc<{ personalCiphertext?: string | null; globalCiphertext?: string | null }>(
      'ai_key_resolve_for_actor',
      { p_token_hash: token }
    );
    const personal = row?.personalCiphertext ? await decryptSecret(row.personalCiphertext, config.secretPepper) : null;
    if (personal) return personal;
    const global = row?.globalCiphertext ? await decryptSecret(row.globalCiphertext, config.secretPepper) : null;
    if (global) return global;
    const envKey = (config.geminiKey || '').trim();
    return envKey || null;
  }

  app.get('/api/teacher/ai/settings', async c => {
    const token = await hash(c);
    const [result, keyStatus] = await Promise.all([
      db.rpc<Record<string, unknown>>('ai_teacher_settings', {
        p_token_hash: token,
        p_daily_limit: config.aiDailyLimit || 18
      }),
      db.rpc<AiKeyStatusRow>('ai_key_status', { p_token_hash: token })
    ]);
    return c.json({
      ...result,
      minIntervalMs,
      keyConfig: buildKeyConfig(keyStatus, !!(config.geminiKey || '').trim())
    });
  });

  app.put('/api/teacher/ai/key', async c => {
    const token = await hash(c);
    const input = await readTeacherBody(c);
    const scope = input.scope;
    if (scope !== 'personal' && scope !== 'global') {
      throw new ApiError(400, 'Phạm vi API key chưa hợp lệ.');
    }
    const rawKey = input.apiKey;
    let status: AiKeyStatusRow;
    if (rawKey === null || rawKey === '') {
      status = await db.rpc<AiKeyStatusRow>('ai_key_set', {
        p_token_hash: token,
        p_scope: scope,
        p_ciphertext: null,
        p_hint: null
      });
    } else {
      const valid = validateGeminiApiKey(rawKey);
      if (!valid) {
        throw new ApiError(400, 'API key Gemini chưa hợp lệ (cần 10–256 ký tự, không chứa khoảng trắng).');
      }
      const ciphertext = await encryptSecret(valid, config.secretPepper);
      const hint = maskApiKey(valid);
      status = await db.rpc<AiKeyStatusRow>('ai_key_set', {
        p_token_hash: token,
        p_scope: scope,
        p_ciphertext: ciphertext,
        p_hint: hint
      });
    }
    return c.json(buildKeyConfig(status, !!(config.geminiKey || '').trim()));
  });

  app.post('/api/teacher/ai/key/test', async c => {
    const token = await hash(c);
    const input = await readTeacherBody(c);
    let apiKey: string | null = null;
    if (typeof input.apiKey === 'string' && input.apiKey.trim()) {
      apiKey = validateGeminiApiKey(input.apiKey);
      if (!apiKey) {
        throw new ApiError(400, 'API key Gemini chưa hợp lệ (cần 10–256 ký tự, không chứa khoảng trắng).');
      }
    } else {
      apiKey = await resolveActorApiKey(token);
      if (!apiKey) {
        throw new ApiError(400, 'Chưa cấu hình GEMINI_API_KEY. Hãy nhập key riêng hoặc nhờ quản trị viên cấu hình key chung.', 'AI_NO_KEY');
      }
    }
    try {
      const result = await probeGeminiKey({
        apiKey,
        model: config.geminiModel || DEFAULT_GEMINI_MODEL,
        fetchFn
      });
      return c.json(result);
    } catch (err) {
      if (err instanceof GeminiError) {
        return c.json({ ok: false, kind: err.kind, error: err.message }, 400);
      }
      return c.json({ ok: false, kind: 'bad', error: 'Chưa kiểm tra được kết nối Gemini.' }, 400);
    }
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
    if (!await resolveActorApiKey(token)) {
      throw new ApiError(400, 'Chưa cấu hình GEMINI_API_KEY. Hãy nhập key riêng hoặc nhờ quản trị viên cấu hình key chung.', 'AI_NO_KEY');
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
    const currentStatus = await db.rpc<Record<string, unknown>>('ai_teacher_run_status', { p_token_hash: token, p_topic_id: id });
    if (!await resolveActorApiKey(token)) {
      throw new ApiError(400, 'Chưa cấu hình GEMINI_API_KEY. Hãy nhập key riêng hoặc nhờ quản trị viên cấu hình key chung.', 'AI_NO_KEY');
    }
    if (currentStatus.state !== 'running') {
      const cfg = await db.rpc<{ used?: number; limit?: number }>('ai_teacher_settings', {
        p_token_hash: token,
        p_daily_limit: config.aiDailyLimit || 18
      });
      return c.json({ ...currentStatus, used: cfg?.used, limit: cfg?.limit, minIntervalMs, step: { processed: false, reason: 'idle' } });
    }
    if (stepBusy) {
      const cfg = await db.rpc<{ used?: number; limit?: number }>('ai_teacher_settings', {
        p_token_hash: token,
        p_daily_limit: config.aiDailyLimit || 18
      });
      return c.json({ ...currentStatus, used: cfg?.used, limit: cfg?.limit, minIntervalMs, step: { processed: false, reason: 'busy_step', waitMs: 3000 } });
    }
    const elapsed = Date.now() - lastGeminiCallAt;
    if (lastGeminiCallAt > 0 && elapsed < minIntervalMs) {
      const cfg = await db.rpc<{ used?: number; limit?: number }>('ai_teacher_settings', {
        p_token_hash: token,
        p_daily_limit: config.aiDailyLimit || 18
      });
      return c.json({
        ...currentStatus,
        used: cfg?.used,
        limit: cfg?.limit,
        minIntervalMs,
        step: { processed: false, reason: 'cooldown', waitMs: minIntervalMs - elapsed }
      });
    }
    stepBusy = true;
    try {
      const step = await processOneAiJob({ db, config, fetchFn });
      if (step.processed) lastGeminiCallAt = Date.now();
      const [status, cfg] = await Promise.all([
        db.rpc<Record<string, unknown>>('ai_teacher_run_status', { p_token_hash: token, p_topic_id: id }),
        db.rpc<{ used?: number; limit?: number }>('ai_teacher_settings', {
          p_token_hash: token,
          p_daily_limit: config.aiDailyLimit || 18
        })
      ]);
      return c.json({ ...status, used: cfg?.used, limit: cfg?.limit, minIntervalMs, step });
    } finally {
      stepBusy = false;
    }
  });
}
