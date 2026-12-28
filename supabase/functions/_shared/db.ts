export interface ApiDb { rpc<T>(name: string, args: Record<string, unknown>): Promise<T> }
export interface ApiConfig {
  supabaseUrl: string;
  serviceRoleKey: string;
  appOrigin: string;
  secretPepper: string;
  googleFormsClientId?: string;
  geminiKey?: string;
  geminiModel?: string;
  geminiThink?: string;
  aiMinIntervalMs?: number;
  aiDailyLimit?: number;
  aiWorkerSecret?: string;
}

export function createRpcDb(url: string, serviceRoleKey: string, fetchFn: typeof fetch = fetch): ApiDb {
  const base = new URL(url);
  if (!['http:', 'https:'].includes(base.protocol) || !serviceRoleKey) throw Error('Missing API database configuration');
  return {
    async rpc<T>(name: string, args: Record<string, unknown>): Promise<T> {
      if (!/^[a-z][a-z0-9_]*$/.test(name)) throw Error('Invalid RPC name');
      const target = new URL(`/rest/v1/rpc/${name}`, base);
      const response = await fetchFn(target, {
        method: 'POST',
        headers: { apikey: serviceRoleKey, Authorization: `Bearer ${serviceRoleKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(args)
      });
      if (!response.ok) {
        const error = await response.json().catch(() => ({})) as { message?: string };
        const known = [
          'AI_LOCKED', 'AI_RUN_ACTIVE', 'AI_NO_KEY',
          'EXAM_LOCKED', 'EXAM_CLOSED', 'EXAM_ATTEMPT_CANCELLED', 'EXAM_ATTEMPT_EXPIRED', 'EXAM_ATTEMPT_FINISHED', 'EXAM_FORBIDDEN', 'EXAM_INVALID_INPUT', 'EXAM_CONFLICT',
          'BANK_HISTORY_SCOPE', 'BANK_HISTORY_CHANGED', 'BANK_TEST_HAS_HISTORY', 'BANK_NOT_EMPTY', 'BANK_SCOPE_INHERITED', 'BANK_NAME_EXISTS',
          'UNAUTHENTICATED', 'FORBIDDEN', 'CONFLICT', 'SESSION_OVERLAP', 'RATE_LIMITED', 'INVALID_INPUT',
          'CLASS_EXISTS', 'NAME_CONFLICT', 'CLASS_HAS_HISTORY', 'STUDENT_HAS_HISTORY', 'NOT_FOUND',
          'QUIZ_NOT_READY', 'QUIZ_MEDIA_NOT_READY', 'ATTEMPT_EXPIRED', 'ATTEMPT_CANCELLED', 'ATTEMPT_FINISHED'
        ];
        throw Error(known.includes(error.message || '') ? error.message : 'Database request failed');
      }
      if (response.status === 204) return undefined as T;
      const text = await response.text();
      if (!text.trim()) return undefined as T;
      return JSON.parse(text) as T;
    }
  };
}
