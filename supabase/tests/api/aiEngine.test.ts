import { expect, it, vi } from 'vitest';
import { parseAi } from '../../functions/api/ai/parse';
import { buildParts } from '../../functions/api/ai/prompt';
import { createGemini, GeminiError, probeGeminiKey, resolveGeminiEndpoint } from '../../functions/api/ai/gemini';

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

it('routes AQ. keys to Vertex AI Express, extracts safe error messages, and probes keys', async () => {
  expect(resolveGeminiEndpoint('AQ.Abc123456', 'gemini-2.5-flash')).toEqual({
    kind: 'vertex-express',
    url: 'https://aiplatform.googleapis.com/v1/publishers/google/models/gemini-2.5-flash:generateContent',
  });
  expect(resolveGeminiEndpoint('AIzaSyTest12345', 'gemini-2.5-flash')).toEqual({
    kind: 'ai-studio',
    url: 'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent',
  });

  await expect(
    createGemini({
      apiKey: 'AQ.Abc123456',
      fetchFn: async () =>
        new Response(JSON.stringify({ error: { message: 'Model not found for key AQ.Abc123456789' } }), { status: 404 }),
    }).generate([{ text: 'hi' }])
  ).rejects.toMatchObject({
    kind: 'config',
    message: expect.stringContaining('[redacted-key]'),
  });

  const probeUrls: string[] = [];
  const ok = await probeGeminiKey({
    apiKey: 'AQ.Abc123456',
    model: 'gemini-2.5-flash',
    fetchFn: async url => {
      probeUrls.push(String(url));
      return Response.json({ candidates: [{ content: { parts: [{ text: 'OK' }] } }] });
    },
  });
  expect(ok).toEqual({ ok: true, endpoint: 'vertex-express', model: 'gemini-2.5-flash' });
  expect(probeUrls[0]).toContain('aiplatform.googleapis.com/v1/publishers/google/models/gemini-2.5-flash:generateContent');

  await expect(
    probeGeminiKey({
      apiKey: 'AIzaSyBadKey123',
      fetchFn: async () => new Response(JSON.stringify({ error: { message: 'API key not valid' } }), { status: 403 }),
    })
  ).rejects.toMatchObject({ kind: 'config' });
});
