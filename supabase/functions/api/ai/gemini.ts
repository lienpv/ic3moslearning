import { parseAi, type AiResult } from './parse.ts';
import { RESPONSE_SCHEMA, SYSTEM_PROMPT, type GeminiPart } from './prompt.ts';

export const DEFAULT_GEMINI_MODEL = 'gemini-flash-latest';

export type GeminiErrorKind = 'quota' | 'rate' | 'busy' | 'config' | 'bad' | 'nokey';
export type GeminiEndpointKind = 'ai-studio' | 'vertex-express';

interface ResolvedRoute {
  endpoint: GeminiEndpointKind;
  model: string;
}

const CACHE_TTL_MS = 10 * 60 * 1000;
const routeCache = new Map<string, ResolvedRoute & { expiresAt: number }>();

export function clearGeminiModelCache(): void {
  routeCache.clear();
}

function cacheKey(apiKey: string, requestedModel: string): string {
  return `${apiKey.slice(0, 8)}:${apiKey.slice(-6)}:${requestedModel}`;
}

function getCachedRoute(apiKey: string, requestedModel: string): ResolvedRoute | null {
  const key = cacheKey(apiKey, requestedModel);
  const entry = routeCache.get(key);
  if (!entry) return null;
  if (entry.expiresAt <= Date.now()) {
    routeCache.delete(key);
    return null;
  }
  return { endpoint: entry.endpoint, model: entry.model };
}

function setCachedRoute(apiKey: string, requestedModel: string, route: ResolvedRoute): void {
  routeCache.set(cacheKey(apiKey, requestedModel), {
    endpoint: route.endpoint,
    model: route.model,
    expiresAt: Date.now() + CACHE_TTL_MS,
  });
}

export class GeminiError extends Error {
  constructor(public readonly kind: GeminiErrorKind, message: string) {
    super(message);
    this.name = 'GeminiError';
  }
}

export function resolveGeminiEndpoint(
  _apiKey: string,
  model: string,
  endpointOverride?: GeminiEndpointKind
): { kind: GeminiEndpointKind; url: string } {
  const encodedModel = encodeURIComponent(model);
  if (endpointOverride === 'vertex-express') {
    return {
      kind: 'vertex-express',
      url: `https://aiplatform.googleapis.com/v1/publishers/google/models/${encodedModel}:generateContent`,
    };
  }
  return {
    kind: 'ai-studio',
    url: `https://generativelanguage.googleapis.com/v1beta/models/${encodedModel}:generateContent`,
  };
}

export function extractGeminiErrorMessage(rawText: string): string {
  let msg = '';
  try {
    const parsed = JSON.parse(rawText) as { error?: { message?: unknown } };
    if (typeof parsed?.error?.message === 'string') {
      msg = parsed.error.message;
    }
  } catch {
    msg = '';
  }
  if (!msg) return '';
  return msg
    .replace(/\s+/g, ' ')
    .replace(/\b(?:AIza|AQ\.)[A-Za-z0-9._-]{6,}/g, '[redacted-key]')
    .trim()
    .slice(0, 200);
}

function classifyHttpError(status: number, rawText: string): GeminiError {
  const detail = extractGeminiErrorMessage(rawText);
  if (status === 429) {
    if (/PerDay/i.test(rawText)) {
      return new GeminiError('quota', 'Hết hạn mức hôm nay, mai bấm chạy tiếp');
    }
    return new GeminiError('rate', 'Gemini đang giới hạn tốc độ, thử lại sau ít phút.');
  }
  if (status === 503) {
    return new GeminiError('busy', 'Gemini đang quá tải, thử lại sau ít phút');
  }
  if (status === 401 || status === 403) {
    return new GeminiError(
      'config',
      'API key Gemini không hợp lệ hoặc không có quyền truy cập' + (detail ? `: ${detail}` : '.')
    );
  }
  if (status === 404) {
    return new GeminiError(
      'config',
      'Không tìm thấy endpoint/model Gemini (HTTP 404)' + (detail ? `: ${detail}` : '. Hãy kiểm tra lại API key và model.')
    );
  }
  if (status === 400 && /API_KEY_INVALID|API key not valid|invalid api key/i.test(rawText)) {
    return new GeminiError(
      'config',
      'API key Gemini không hợp lệ' + (detail ? `: ${detail}` : '.')
    );
  }
  return new GeminiError('bad', `Gemini trả lỗi HTTP ${status}` + (detail ? `: ${detail}` : '.'));
}

const EXCLUDED_MODEL_RE = /embed|imagen|veo|lyria|aqa|tts|audio|live|robotics|computer-use|image-generation|gemma/i;

function modelScore(name: string): number {
  if (name === 'gemini-flash-latest') return 10000;
  if (name === 'gemini-flash-lite-latest') return 9500;
  const isFlash = /flash/i.test(name);
  const isPreview = /preview|exp/i.test(name);
  const versionMatch = name.match(/^gemini-(\d+)(?:\.(\d+))?/i);
  const major = versionMatch ? Number(versionMatch[1]) : 0;
  const minor = versionMatch && versionMatch[2] ? Number(versionMatch[2]) : 0;
  const versionScore = major * 100 + minor * 10;
  if (isFlash && !isPreview) return 5000 + versionScore;
  if (isFlash && isPreview) return 3000 + versionScore;
  return 1000 + versionScore;
}

export function pickBestGeminiModel(
  models: { name?: string; supportedGenerationMethods?: string[] }[],
  exclude: Set<string> = new Set()
): string | null {
  const candidates: string[] = [];
  for (const entry of models) {
    const rawName = typeof entry?.name === 'string' ? entry.name.trim() : '';
    if (!rawName) continue;
    const name = rawName.replace(/^models\//, '');
    if (!name || exclude.has(name)) continue;
    if (!/^gemini-/i.test(name)) continue;
    if (EXCLUDED_MODEL_RE.test(name)) continue;
    const methods = entry?.supportedGenerationMethods;
    if (Array.isArray(methods) && !methods.includes('generateContent')) continue;
    candidates.push(name);
  }
  if (candidates.length === 0) return null;
  candidates.sort((a, b) => modelScore(b) - modelScore(a) || a.localeCompare(b));
  return candidates[0];
}

async function discoverAiStudioModel(
  apiKey: string,
  fetchFn: typeof fetch,
  exclude: Set<string>
): Promise<string | null> {
  try {
    const response = await fetchFn('https://generativelanguage.googleapis.com/v1beta/models?pageSize=100', {
      method: 'GET',
      headers: { 'x-goog-api-key': apiKey },
      signal: AbortSignal.timeout(15000),
    });
    if (!response.ok) return null;
    const data = (await response.json()) as { models?: { name?: string; supportedGenerationMethods?: string[] }[] };
    if (!Array.isArray(data?.models)) return null;
    return pickBestGeminiModel(data.models, exclude);
  } catch {
    return null;
  }
}

function isAuthConfigError(status: number, rawText: string): boolean {
  return status === 401 || status === 403 || (status === 400 && /API_KEY_INVALID|API key not valid|invalid api key/i.test(rawText));
}

function vertexModelFor(requestedModel: string): string {
  return requestedModel === DEFAULT_GEMINI_MODEL ? 'gemini-2.5-flash' : requestedModel;
}

export async function probeGeminiKey(opts: {
  apiKey?: string;
  model?: string;
  fetchFn?: typeof fetch;
}): Promise<{ ok: true; endpoint: GeminiEndpointKind; model: string }> {
  const apiKey = (opts.apiKey || '').trim();
  const requestedModel = (opts.model || '').trim() || DEFAULT_GEMINI_MODEL;
  const fetchFn = opts.fetchFn || fetch;
  if (!apiKey) {
    throw new GeminiError('nokey', 'Chưa cấu hình GEMINI_API_KEY trên máy chủ.');
  }

  const callProbe = async (endpoint: GeminiEndpointKind, model: string) => {
    const { url } = resolveGeminiEndpoint(apiKey, model, endpoint);
    const response = await fetchFn(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey,
      },
      body: JSON.stringify({
        contents: [{ role: 'user', parts: [{ text: 'Trả lời 1 từ: OK' }] }],
        generationConfig: { maxOutputTokens: 16 },
      }),
      signal: AbortSignal.timeout(20000),
    });
    const rawText = await response.text().catch(() => '');
    return { response, rawText };
  };

  const cached = getCachedRoute(apiKey, requestedModel);
  const initialRoute: ResolvedRoute = cached ?? { endpoint: 'ai-studio', model: requestedModel };
  const first = await callProbe(initialRoute.endpoint, initialRoute.model);
  if (first.response.ok) {
    setCachedRoute(apiKey, requestedModel, initialRoute);
    return { ok: true, endpoint: initialRoute.endpoint, model: initialRoute.model };
  }

  const firstError = classifyHttpError(first.response.status, first.rawText);

  if (initialRoute.endpoint === 'ai-studio' && first.response.status === 404) {
    const discovered = await discoverAiStudioModel(apiKey, fetchFn, new Set([initialRoute.model]));
    if (discovered) {
      const retry = await callProbe('ai-studio', discovered);
      if (retry.response.ok) {
        setCachedRoute(apiKey, requestedModel, { endpoint: 'ai-studio', model: discovered });
        return { ok: true, endpoint: 'ai-studio', model: discovered };
      }
    }
  }

  if (initialRoute.endpoint === 'ai-studio' && /^AQ\./.test(apiKey) && isAuthConfigError(first.response.status, first.rawText)) {
    const vModel = vertexModelFor(requestedModel);
    const fallback = await callProbe('vertex-express', vModel);
    if (fallback.response.ok) {
      setCachedRoute(apiKey, requestedModel, { endpoint: 'vertex-express', model: vModel });
      return { ok: true, endpoint: 'vertex-express', model: vModel };
    }
    throw firstError;
  }

  throw firstError;
}

export function createGemini(opts: {
  apiKey?: string;
  model?: string;
  think?: string;
  fetchFn?: typeof fetch;
}): { generate(parts: GeminiPart[]): Promise<AiResult & { model?: string }> } {
  const apiKey = (opts.apiKey || '').trim();
  const requestedModel = (opts.model || '').trim() || DEFAULT_GEMINI_MODEL;
  const think = (opts.think || 'low').trim().toLowerCase();
  const fetchFn = opts.fetchFn || fetch;

  async function generateOnRoute(
    parts: GeminiPart[],
    endpoint: GeminiEndpointKind,
    model: string
  ): Promise<{ ok: true; result: AiResult & { model: string } } | { ok: false; status: number; rawText: string; error: GeminiError }> {
    const altThink = think === 'low' ? 'medium' : 'low';
    const attempts: { thinkingLevel?: string; useSchema: boolean }[] = think === 'off'
      ? [{ useSchema: true }, { useSchema: false }]
      : [
          { thinkingLevel: think, useSchema: true },
          { thinkingLevel: altThink, useSchema: true },
          { useSchema: true },
          { useSchema: false }
        ];

    const { url } = resolveGeminiEndpoint(apiKey, model, endpoint);

    for (let i = 0; i < attempts.length; i++) {
      const cfg = attempts[i];
      const generationConfig: Record<string, unknown> = {};
      if (cfg.useSchema) {
        generationConfig.responseMimeType = 'application/json';
        generationConfig.responseSchema = RESPONSE_SCHEMA;
      }
      if (cfg.thinkingLevel) {
        generationConfig.thinkingConfig = { thinkingLevel: cfg.thinkingLevel };
      }

      const response = await fetchFn(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey
        },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: SYSTEM_PROMPT }] },
          contents: [{ role: 'user', parts }],
          generationConfig
        }),
        signal: AbortSignal.timeout(60000)
      });

      if (response.status === 400 && i < attempts.length - 1) {
        const errText = await response.text().catch(() => '');
        if (/API_KEY_INVALID|API key not valid|invalid api key/i.test(errText)) {
          return { ok: false, status: 400, rawText: errText, error: classifyHttpError(400, errText) };
        }
        continue;
      }

      const rawText = await response.text().catch(() => '');
      if (!response.ok) {
        return { ok: false, status: response.status, rawText, error: classifyHttpError(response.status, rawText) };
      }

      let data: { candidates?: { content?: { parts?: { text?: string }[] } }[] };
      try {
        data = JSON.parse(rawText);
      } catch {
        return { ok: false, status: 502, rawText: '', error: new GeminiError('bad', 'Gemini trả dữ liệu không hợp lệ.') };
      }
      const text = data.candidates?.[0]?.content?.parts?.map(p => p.text || '').join('').trim() || '';
      if (!text) {
        return { ok: false, status: 502, rawText: '', error: new GeminiError('bad', 'Gemini không trả về nội dung lời giải.') };
      }
      return { ok: true, result: { ...parseAi(text), model } };
    }

    return { ok: false, status: 500, rawText: '', error: new GeminiError('bad', 'Không gọi được Gemini.') };
  }

  return {
    async generate(parts: GeminiPart[]): Promise<AiResult & { model?: string }> {
      if (!apiKey) {
        throw new GeminiError('nokey', 'Chưa cấu hình GEMINI_API_KEY trên máy chủ.');
      }

      const cached = getCachedRoute(apiKey, requestedModel);
      const initialRoute: ResolvedRoute = cached ?? { endpoint: 'ai-studio', model: requestedModel };
      const first = await generateOnRoute(parts, initialRoute.endpoint, initialRoute.model);
      if (first.ok) {
        setCachedRoute(apiKey, requestedModel, initialRoute);
        return first.result;
      }

      if (initialRoute.endpoint === 'ai-studio' && first.status === 404) {
        const discovered = await discoverAiStudioModel(apiKey, fetchFn, new Set([initialRoute.model]));
        if (discovered) {
          const retry = await generateOnRoute(parts, 'ai-studio', discovered);
          if (retry.ok) {
            setCachedRoute(apiKey, requestedModel, { endpoint: 'ai-studio', model: discovered });
            return retry.result;
          }
        }
      }

      if (initialRoute.endpoint === 'ai-studio' && /^AQ\./.test(apiKey) && isAuthConfigError(first.status, first.rawText)) {
        const vModel = vertexModelFor(requestedModel);
        const fallback = await generateOnRoute(parts, 'vertex-express', vModel);
        if (fallback.ok) {
          setCachedRoute(apiKey, requestedModel, { endpoint: 'vertex-express', model: vModel });
          return fallback.result;
        }
        throw first.error;
      }

      throw first.error;
    }
  };
}
