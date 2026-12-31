import { parseAi, type AiResult } from './parse.ts';
import { RESPONSE_SCHEMA, SYSTEM_PROMPT, type GeminiPart } from './prompt.ts';

export type GeminiErrorKind = 'quota' | 'rate' | 'busy' | 'config' | 'bad' | 'nokey';
export type GeminiEndpointKind = 'vertex-express' | 'ai-studio';

export class GeminiError extends Error {
  constructor(public readonly kind: GeminiErrorKind, message: string) {
    super(message);
    this.name = 'GeminiError';
  }
}

export function resolveGeminiEndpoint(apiKey: string, model: string): { kind: GeminiEndpointKind; url: string } {
  const encodedModel = encodeURIComponent(model);
  if (/^AQ\./.test(apiKey.trim())) {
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

export async function probeGeminiKey(opts: {
  apiKey?: string;
  model?: string;
  fetchFn?: typeof fetch;
}): Promise<{ ok: true; endpoint: GeminiEndpointKind; model: string }> {
  const apiKey = (opts.apiKey || '').trim();
  const model = (opts.model || '').trim() || 'gemini-2.5-flash';
  const fetchFn = opts.fetchFn || fetch;
  if (!apiKey) {
    throw new GeminiError('nokey', 'Chưa cấu hình GEMINI_API_KEY trên máy chủ.');
  }
  const endpoint = resolveGeminiEndpoint(apiKey, model);
  const response = await fetchFn(endpoint.url, {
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
  if (!response.ok) {
    throw classifyHttpError(response.status, rawText);
  }
  return { ok: true, endpoint: endpoint.kind, model };
}

export function createGemini(opts: {
  apiKey?: string;
  model?: string;
  think?: string;
  fetchFn?: typeof fetch;
}): { generate(parts: GeminiPart[]): Promise<AiResult> } {
  const apiKey = (opts.apiKey || '').trim();
  const model = (opts.model || '').trim() || 'gemini-2.5-flash';
  const think = (opts.think || 'low').trim().toLowerCase();
  const fetchFn = opts.fetchFn || fetch;

  return {
    async generate(parts: GeminiPart[]): Promise<AiResult> {
      if (!apiKey) {
        throw new GeminiError('nokey', 'Chưa cấu hình GEMINI_API_KEY trên máy chủ.');
      }

      const altThink = think === 'low' ? 'medium' : 'low';
      const attempts: { thinkingLevel?: string; useSchema: boolean }[] = think === 'off'
        ? [{ useSchema: true }, { useSchema: false }]
        : [
            { thinkingLevel: think, useSchema: true },
            { thinkingLevel: altThink, useSchema: true },
            { useSchema: true },
            { useSchema: false }
          ];

      const { url } = resolveGeminiEndpoint(apiKey, model);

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
            throw classifyHttpError(400, errText);
          }
          continue;
        }

        const rawText = await response.text().catch(() => '');
        if (!response.ok) {
          throw classifyHttpError(response.status, rawText);
        }

        let data: { candidates?: { content?: { parts?: { text?: string }[] } }[] };
        try {
          data = JSON.parse(rawText);
        } catch {
          throw new GeminiError('bad', 'Gemini trả dữ liệu không hợp lệ.');
        }
        const text = data.candidates?.[0]?.content?.parts?.map(p => p.text || '').join('').trim() || '';
        if (!text) {
          throw new GeminiError('bad', 'Gemini không trả về nội dung lời giải.');
        }
        return parseAi(text);
      }

      throw new GeminiError('bad', 'Không gọi được Gemini.');
    }
  };
}
