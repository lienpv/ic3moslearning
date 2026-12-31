export interface AiCachedData {
  summary: string;
  detail: string;
  answer: string;
}

const PREFIX = 'ic3-ai-exp:';
const MAX_ENTRIES = 120;
const memoryCache = new Map<string, AiCachedData>();

function getSessionStore(): Storage | null {
  try {
    return typeof sessionStorage !== 'undefined' ? sessionStorage : null;
  } catch {
    return null;
  }
}

export function aiCacheKey(versionId: string | undefined, attemptId: string, questionId: string): string {
  return versionId ? `${versionId}:${questionId}` : `${attemptId}:${questionId}`;
}

export function readCachedAiExplanation(key: string): AiCachedData | null {
  const mem = memoryCache.get(key);
  if (mem) return mem;
  const store = getSessionStore();
  if (!store) return null;
  try {
    const raw = store.getItem(PREFIX + key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<AiCachedData> | null;
    if (!parsed || typeof parsed.detail !== 'string') return null;
    const value: AiCachedData = {
      summary: typeof parsed.summary === 'string' ? parsed.summary : '',
      detail: parsed.detail,
      answer: typeof parsed.answer === 'string' ? parsed.answer : '',
    };
    memoryCache.set(key, value);
    return value;
  } catch {
    return null;
  }
}

export function writeCachedAiExplanation(key: string, data: AiCachedData): void {
  if (memoryCache.size >= MAX_ENTRIES && !memoryCache.has(key)) {
    const oldest = memoryCache.keys().next().value;
    if (oldest) memoryCache.delete(oldest);
  }
  memoryCache.set(key, data);
  const store = getSessionStore();
  if (!store) return;
  try {
    const keys: string[] = [];
    for (let i = 0; i < store.length; i++) {
      const k = store.key(i);
      if (k && k.startsWith(PREFIX)) keys.push(k);
    }
    if (keys.length >= MAX_ENTRIES && !store.getItem(PREFIX + key)) {
      store.removeItem(keys[0]);
    }
    store.setItem(PREFIX + key, JSON.stringify(data));
  } catch {}
}

export function clearAiExplanationCache(): void {
  memoryCache.clear();
  const store = getSessionStore();
  if (!store) return;
  try {
    const keys: string[] = [];
    for (let i = 0; i < store.length; i++) {
      const k = store.key(i);
      if (k && k.startsWith(PREFIX)) keys.push(k);
    }
    for (const k of keys) store.removeItem(k);
  } catch {}
}
