import type { ApiConfig, ApiDb } from '../../_shared/db.ts';
import { decryptSecret } from '../../_shared/secretBox.ts';
import { createGemini, DEFAULT_GEMINI_MODEL, GeminiError } from './gemini.ts';
import { buildParts, type PromptQuestion } from './prompt.ts';

interface ClaimResult {
  claimed: boolean;
  reason?: string;
  topicId?: string;
  questionId?: string;
  versionHash?: string;
  retries?: number;
  startedBy?: string | null;
  personalKeyCiphertext?: string | null;
  globalKeyCiphertext?: string | null;
  question?: PromptQuestion & { id: string };
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 8192) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
  }
  return btoa(binary);
}

export async function processOneAiJob(opts: {
  db: ApiDb;
  config: ApiConfig;
  fetchFn?: typeof fetch;
}): Promise<{ processed: boolean; reason?: string; saved?: boolean; kind?: string }> {
  const fetchFn = opts.fetchFn || fetch;
  const dailyLimit = Math.max(1, opts.config.aiDailyLimit || 18);
  const claim = await opts.db.rpc<ClaimResult>('ai_worker_claim', { p_daily_limit: dailyLimit });
  if (!claim?.claimed || !claim.questionId || !claim.versionHash || !claim.question) {
    return { processed: false, reason: claim?.reason || 'idle' };
  }

  const readImage = async (path: string): Promise<{ mime: string; data: string } | null> => {
    try {
      const response = await fetchFn(
        new URL('/storage/v1/object/ic3-quiz-media/' + path, opts.config.supabaseUrl),
        {
          headers: {
            apikey: opts.config.serviceRoleKey,
            Authorization: 'Bearer ' + opts.config.serviceRoleKey
          },
          signal: AbortSignal.timeout(8000)
        }
      );
      if (!response.ok) return null;
      const mime = (response.headers.get('Content-Type') || 'image/png').split(';')[0].trim();
      const buffer = new Uint8Array(await response.arrayBuffer());
      if (!buffer.length) return null;
      return { mime, data: bytesToBase64(buffer) };
    } catch {
      return null;
    }
  };

  try {
    const parts = await buildParts(claim.question, readImage);
    const model = opts.config.geminiModel || DEFAULT_GEMINI_MODEL;
    const personalKey = claim.personalKeyCiphertext
      ? await decryptSecret(claim.personalKeyCiphertext, opts.config.secretPepper)
      : null;
    const globalKey = !personalKey && claim.globalKeyCiphertext
      ? await decryptSecret(claim.globalKeyCiphertext, opts.config.secretPepper)
      : null;
    const apiKey = personalKey || globalKey || opts.config.geminiKey;
    const gemini = createGemini({
      apiKey,
      model,
      think: opts.config.geminiThink || 'low',
      fetchFn
    });
    const result = await gemini.generate(parts);
    const saved = await opts.db.rpc<{ saved: boolean; reason?: string }>('ai_worker_complete', {
      p_question_id: claim.questionId,
      p_version_hash: claim.versionHash,
      p_summary: result.summary,
      p_detail: result.detail,
      p_answer: result.answer,
      p_model: result.model || model
    });
    return { processed: true, saved: saved.saved, reason: saved.reason };
  } catch (err) {
    const kind = err instanceof GeminiError ? err.kind : 'bad';
    const message = err instanceof Error ? err.message : 'Lỗi không xác định khi tạo lời giải AI.';
    const retryMs = kind === 'busy' ? 65000 : Math.max(opts.config.aiMinIntervalMs || 13000, 30000);
    const nextRunAt = new Date(Date.now() + retryMs).toISOString();
    await opts.db.rpc('ai_worker_fail', {
      p_question_id: claim.questionId,
      p_kind: kind,
      p_error: message,
      p_next_run_at: kind === 'rate' || kind === 'busy' ? nextRunAt : null
    });
    return { processed: true, saved: false, kind, reason: message };
  }
}
