import { afterEach, expect, it, vi } from 'vitest';
import { parseAi } from '../../functions/api/ai/parse';
import { buildParts } from '../../functions/api/ai/prompt';
import {
  clearGeminiModelCache,
  createGemini,
  GeminiError,
  probeGeminiKey,
  resolveGeminiEndpoint,
} from '../../functions/api/ai/gemini';

afterEach(() => {
  clearGeminiModelCache();
});

it('parses fenced/plain JSON, array fields, and truncates long raw text safely', () => {
  expect(parseAi('```json\n{"tomtat":"Gợi ý","chitiet":["Dòng 1","Dòng 2"],"dapan":"Chuột"}\n```')).toEqual({
    summary: 'Gợi ý',
    detail: 'Dòng 1\nDòng 2',
    answer: 'Chuột'
  });
  expect(parseAi('X'.repeat(3000)).detail.length).toBe(1500);
  expect(parseAi('Văn bản thường')).toEqual({ summary: '', detail: 'Văn bản thường', answer: '' });
});

it('builds prompts without A/B/C/D labels and attaches inline images', async () => {
  const parts = await buildParts(
    {
      qtype: 'mc',
      body: 'Thiết bị nào dùng để di chuyển con trỏ?',
      image: 'teacher/u/img.png',
      options: [{ text: 'Chuột' }, { text: 'Màn hình' }],
      rows: null,
      answer: [0]
    },
    async () => ({ mime: 'image/png', data: 'BASE64' })
  );
  expect(parts[0].text).toContain('Chuột');
  expect(parts[0].text).not.toMatch(/\bA\./);
  expect(parts[1]).toEqual({ inline_data: { mime_type: 'image/png', data: 'BASE64' } });
});

it('falls back on 400 and classifies 429 quota/rate, 503 busy, and missing key', async () => {
  const noKeyFetch = vi.fn();
  await expect(createGemini({ apiKey: '', fetchFn: noKeyFetch }).generate([{ text: 'hi' }])).rejects.toMatchObject({ kind: 'nokey' });
  expect(noKeyFetch).not.toHaveBeenCalled();

  const calls: Record<string, unknown>[] = [];
  const fallbackFetch = vi.fn(async (_url, init) => {
    calls.push(JSON.parse(String(init?.body)));
    if (calls.length === 1) return new Response('bad config', { status: 400 });
    return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: '{"tomtat":"Gợi ý","chitiet":"Chi tiết","dapan":"Đáp án"}' }] } }] }), { status: 200 });
  });
  const result = await createGemini({ apiKey: 'test-key', model: 'gemini-2.5-flash', think: 'low', fetchFn: fallbackFetch }).generate([{ text: 'hi' }]);
  expect(result.answer).toBe('Đáp án');
  expect(calls).toHaveLength(2);

  await expect(
    createGemini({ apiKey: 'test-key', fetchFn: async () => new Response('Quota exceeded PerDay', { status: 429 }) }).generate([{ text: 'hi' }])
  ).rejects.toMatchObject({ kind: 'quota' });

  await expect(
    createGemini({ apiKey: 'test-key', fetchFn: async () => new Response('rate limit', { status: 429 }) }).generate([{ text: 'hi' }])
  ).rejects.toBeInstanceOf(GeminiError);

  await expect(
    createGemini({ apiKey: 'test-key', fetchFn: async () => new Response('overloaded', { status: 503 }) }).generate([{ text: 'hi' }])
  ).rejects.toMatchObject({ kind: 'busy' });
});

it('defaults both AQ. and AIza keys to AI Studio, auto-discovers model on 404, and falls back cleanly on AQ. 403', async () => {
  expect(resolveGeminiEndpoint('AQ.Abc123456', 'gemini-flash-latest')).toEqual({
    kind: 'ai-studio',
    url: 'https://generativelanguage.googleapis.com/v1beta/models/gemini-flash-latest:generateContent',
  });
  expect(resolveGeminiEndpoint('AIzaSyTest12345', 'gemini-flash-latest')).toEqual({
    kind: 'ai-studio',
    url: 'https://generativelanguage.googleapis.com/v1beta/models/gemini-flash-latest:generateContent',
  });
  expect(resolveGeminiEndpoint('AQ.Abc123456', 'gemini-2.5-flash', 'vertex-express')).toEqual({
    kind: 'vertex-express',
    url: 'https://aiplatform.googleapis.com/v1/publishers/google/models/gemini-2.5-flash:generateContent',
  });

  // 404 on requested model triggers /v1beta/models discovery and succeeds on discovered model.
  const calls: string[] = [];
  const discovered = await createGemini({
    apiKey: 'AQ.AbcDiscover1',
    model: 'gemini-2.5-flash',
    fetchFn: async url => {
      const s = String(url);
      calls.push(s);
      if (s.includes('/models/gemini-2.5-flash:generateContent')) {
        return new Response(JSON.stringify({ error: { message: 'Model not found for key AQ.AbcDiscover1' } }), { status: 404 });
      }
      if (s.includes('/v1beta/models?pageSize=100')) {
        return Response.json({
          models: [
            { name: 'models/text-embedding-004', supportedGenerationMethods: ['embedContent'] },
            { name: 'models/gemini-3.5-flash-lite', supportedGenerationMethods: ['generateContent'] },
          ],
        });
      }
      if (s.includes('/models/gemini-3.5-flash-lite:generateContent')) {
        return Response.json({
          candidates: [{ content: { parts: [{ text: '{"tomtat":"Gợi ý","chitiet":"Chi tiết","dapan":"Đáp án"}' }] } }],
        });
      }
      return new Response('unexpected', { status: 500 });
    },
  }).generate([{ text: 'hi' }]);
  expect(discovered.answer).toBe('Đáp án');
  expect(discovered.model).toBe('gemini-3.5-flash-lite');
  expect(calls.length).toBe(3);

  // When 404 has no discoverable fallback, redact key and classify as config.
  await expect(
    createGemini({
      apiKey: 'AQ.AbcNoModel1',
      fetchFn: async url => {
        if (String(url).includes('?pageSize=100')) return Response.json({ models: [] });
        return new Response(JSON.stringify({ error: { message: 'Model not found for key AQ.AbcNoModel1' } }), { status: 404 });
      },
    }).generate([{ text: 'hi' }])
  ).rejects.toMatchObject({
    kind: 'config',
    message: expect.stringContaining('[redacted-key]'),
  });

  // AQ. key that gets 403 on AI Studio falls back to Vertex AI Express if Vertex succeeds.
  const vertexUrls: string[] = [];
  const okVertex = await probeGeminiKey({
    apiKey: 'AQ.AbcVertexOnly1',
    model: 'gemini-flash-latest',
    fetchFn: async url => {
      const s = String(url);
      vertexUrls.push(s);
      if (s.includes('generativelanguage.googleapis.com')) {
        return new Response(JSON.stringify({ error: { message: 'AI Studio denied' } }), { status: 403 });
      }
      return Response.json({ candidates: [{ content: { parts: [{ text: 'OK' }] } }] });
    },
  });
  expect(okVertex).toEqual({ ok: true, endpoint: 'vertex-express', model: 'gemini-2.5-flash' });
  expect(vertexUrls[0]).toContain('generativelanguage.googleapis.com');
  expect(vertexUrls[1]).toContain('aiplatform.googleapis.com/v1/publishers/google/models/gemini-2.5-flash:generateContent');

  // If BOTH AI Studio and Vertex fail for an AQ. key, rethrow the original AI Studio error.
  await expect(
    probeGeminiKey({
      apiKey: 'AQ.AbcBothFail1',
      fetchFn: async url => {
        if (String(url).includes('generativelanguage.googleapis.com')) {
          return new Response(JSON.stringify({ error: { message: 'AI Studio invalid key' } }), { status: 403 });
        }
        return new Response(JSON.stringify({ error: { message: 'Agent Platform API disabled' } }), { status: 403 });
      },
    })
  ).rejects.toMatchObject({
    kind: 'config',
    message: expect.stringContaining('AI Studio invalid key'),
  });
});
