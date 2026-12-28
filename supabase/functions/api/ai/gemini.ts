import { parseAi, type AiResult } from './parse.ts';
import { RESPONSE_SCHEMA, SYSTEM_PROMPT, type GeminiPart } from './prompt.ts';

export type GeminiErrorKind = 'quota' | 'rate' | 'busy' | 'bad' | 'nokey';

export class GeminiError extends Error {
  constructor(public readonly kind: GeminiErrorKind, message: string) {
    super(message);
    this.name = 'GeminiError';
  }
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

      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;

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
          await response.text().catch(() => '');
          continue;
        }

        const rawText = await response.text().catch(() => '');
        if (response.status === 429) {
          if (/PerDay/i.test(rawText)) {
            throw new GeminiError('quota', 'Hết hạn mức hôm nay, mai bấm chạy tiếp');
          }
          throw new GeminiError('rate', 'Gemini đang giới hạn tốc độ, thử lại sau ít phút.');
        }
        if (response.status === 503) {
          throw new GeminiError('busy', 'Gemini đang quá tải, thử lại sau ít phút');
        }
        if (!response.ok) {
          throw new GeminiError('bad', `Gemini trả lỗi HTTP ${response.status}.`);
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
