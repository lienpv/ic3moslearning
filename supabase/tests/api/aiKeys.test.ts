import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApi } from '../../functions/api/app';
import { decryptSecret, encryptSecret, maskApiKey, validateGeminiApiKey } from '../../functions/_shared/secretBox';
import { processOneAiJob } from '../../functions/api/ai/jobs';
import { clearGeminiModelCache } from '../../functions/api/ai/gemini';

afterEach(() => {
  clearGeminiModelCache();
});

const PEPPER = 'test-pepper-value-at-least-32-chars-long';
const TOKEN = 'a'.repeat(64);
const ORIGIN = 'https://school.example';

function makeConfig(geminiKey?: string) {
  return {
    appOrigin: ORIGIN,
    supabaseUrl: 'https://school.supabase.co',
    serviceRoleKey: 'service-role-test',
    secretPepper: PEPPER,
    geminiKey,
    geminiModel: 'gemini-2.5-flash',
    geminiThink: 'low',
    aiDailyLimit: 18,
  };
}

describe('secretBox encryption', () => {
  it('encrypts/decrypts with unique IVs, masks safely, and rejects tampering or wrong pepper', async () => {
    const plain = 'AIzaSyTestKey1234567890';
    const c1 = await encryptSecret(plain, PEPPER);
    const c2 = await encryptSecret(plain, PEPPER);
    expect(c1).not.toBe(c2);
    expect(await decryptSecret(c1, PEPPER)).toBe(plain);
    expect(await decryptSecret(c1, 'wrong-pepper-value-at-least-32-chars')).toBeNull();
    expect(await decryptSecret(c1.slice(0, -2) + '00', PEPPER)).toBeNull();
    expect(maskApiKey(plain)).toBe('AIza••••7890');
    expect(maskApiKey('short12345')).toBe('••••2345');
    expect(validateGeminiApiKey('  AIzaSyValidKey123  ')).toBe('AIzaSyValidKey123');
    expect(validateGeminiApiKey('bad key with space')).toBeNull();
    expect(validateGeminiApiKey('short')).toBeNull();
  });
});

describe('teacher AI key routes', () => {
  it('returns keyConfig on GET settings, saves encrypted keys on PUT, and clears on null', async () => {
    let savedCipher: string | null = null;
    let savedHint: string | null = null;
    const rpcCalls: { fn: string; args: Record<string, unknown> }[] = [];

    const app = createApi({
      config: makeConfig(),
      db: {
        async rpc<T>(fn: string, args: Record<string, unknown>) {
          rpcCalls.push({ fn, args });
          if (fn === 'ai_teacher_settings') {
            return { enabled: true, examEnabled: false, used: 2, limit: 18 } as T;
          }
          if (fn === 'ai_key_status') {
            return {
              isAdmin: false,
              personal: { configured: !!savedCipher, hint: savedHint, updatedAt: savedCipher ? '2026-12-31T00:00:00Z' : null },
              global: { configured: false, hint: null, updatedAt: null },
            } as T;
          }
          if (fn === 'ai_key_set') {
            savedCipher = (args.p_ciphertext as string | null) ?? null;
            savedHint = (args.p_hint as string | null) ?? null;
            return {
              isAdmin: false,
              personal: { configured: !!savedCipher, hint: savedHint, updatedAt: savedCipher ? '2026-12-31T00:00:00Z' : null },
              global: { configured: false, hint: null, updatedAt: null },
            } as T;
          }
          if (fn === 'ai_key_resolve_for_actor') {
            return { personalCiphertext: savedCipher, globalCiphertext: null } as T;
          }
          if (fn === 'ai_teacher_run_start') {
            return { topicId: 't1', total: 1, done: 0, state: 'running', pausedReason: null, lastError: null } as T;
          }
          throw new Error('Unexpected RPC: ' + fn);
        },
      },
    });

    const initial = await app.request('/api/teacher/ai/settings', {
      headers: { Cookie: `ic3_teacher_session=${TOKEN}` },
    });
    expect(initial.status).toBe(200);
    expect((await initial.json()).keyConfig.activeSource).toBe('none');

    const bad = await app.request('/api/teacher/ai/key', {
      method: 'PUT',
      headers: { Origin: ORIGIN, Cookie: `ic3_teacher_session=${TOKEN}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ scope: 'personal', apiKey: 'bad key' }),
    });
    expect(bad.status).toBe(400);

    const runNoKey = await app.request('/api/teacher/ai/runs', {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: `ic3_teacher_session=${TOKEN}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ topicId: 't1' }),
    });
    expect(runNoKey.status).toBe(400);

    const save = await app.request('/api/teacher/ai/key', {
      method: 'PUT',
      headers: { Origin: ORIGIN, Cookie: `ic3_teacher_session=${TOKEN}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ scope: 'personal', apiKey: 'AIzaSyPersonalKey9999' }),
    });
    expect(save.status).toBe(200);
    const savedBody = await save.json();
    expect(savedBody.activeSource).toBe('personal');
    expect(savedBody.personal.hint).toBe('AIza••••9999');
    expect(savedCipher).not.toContain('AIzaSyPersonalKey9999');
    expect(await decryptSecret(savedCipher!, PEPPER)).toBe('AIzaSyPersonalKey9999');

    const runWithKey = await app.request('/api/teacher/ai/runs', {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: `ic3_teacher_session=${TOKEN}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ topicId: 't1' }),
    });
    expect(runWithKey.status).toBe(202);

    const cleared = await app.request('/api/teacher/ai/key', {
      method: 'PUT',
      headers: { Origin: ORIGIN, Cookie: `ic3_teacher_session=${TOKEN}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ scope: 'personal', apiKey: null }),
    });
    expect(cleared.status).toBe(200);
    expect((await cleared.json()).activeSource).toBe('none');
    expect(savedCipher).toBeNull();
  });

  it('resolves worker key in order: personal > global > env', async () => {
    const personalEnc = await encryptSecret('AIzaSyPersonal1111', PEPPER);
    const globalEnc = await encryptSecret('AIzaSyGlobal2222', PEPPER);

    async function runWith(claimExtras: Record<string, unknown>, envKey?: string) {
      let seenKey: string | null = null;
      const fetchFn = vi.fn(async (_url: string | URL | Request, init?: RequestInit) => {
        const headers = new Headers(init?.headers);
        seenKey = headers.get('x-goog-api-key');
        return Response.json({
          candidates: [{ content: { parts: [{ text: '{"tomtat":"ok","chitiet":"ok","dapan":"ok"}' }] } }],
        });
      });
      await processOneAiJob({
        config: makeConfig(envKey),
        fetchFn: fetchFn as unknown as typeof fetch,
        db: {
          async rpc<T>(fn: string) {
            if (fn === 'ai_worker_claim') {
              return {
                claimed: true,
                topicId: 't1',
                questionId: 'q1',
                versionHash: 'hash1',
                ...claimExtras,
                question: { id: 'q1', qtype: 'mc', body: 'Câu 1', image: null, options: [{ text: 'A' }], rows: null, answer: [0] },
              } as T;
            }
            return { saved: true } as T;
          },
        },
      });
      return seenKey;
    }

    expect(await runWith({ personalKeyCiphertext: personalEnc, globalKeyCiphertext: globalEnc }, 'AIzaSyEnv3333')).toBe('AIzaSyPersonal1111');
    expect(await runWith({ personalKeyCiphertext: null, globalKeyCiphertext: globalEnc }, 'AIzaSyEnv3333')).toBe('AIzaSyGlobal2222');
    expect(await runWith({ personalKeyCiphertext: null, globalKeyCiphertext: null }, 'AIzaSyEnv3333')).toBe('AIzaSyEnv3333');
  });

  it('enforces server-side cooldown between consecutive /step calls and returns quota metadata', async () => {
    const globalEnc = await encryptSecret('AIzaSyGlobal2222', PEPPER);
    let geminiCalls = 0;
    const formsFetch = vi.fn(async () => {
      geminiCalls++;
      return Response.json({
        candidates: [{ content: { parts: [{ text: '{"tomtat":"ok","chitiet":"ok","dapan":"ok"}' }] } }],
      });
    });

    const app = createApi({
      config: { ...makeConfig(), aiMinIntervalMs: 15000 },
      formsFetch: formsFetch as unknown as typeof fetch,
      db: {
        async rpc<T>(fn: string) {
          if (fn === 'ai_teacher_run_status') {
            return { topicId: 't1', total: 2, done: 1, state: 'running', pausedReason: null, lastError: null } as T;
          }
          if (fn === 'ai_key_resolve_for_actor') {
            return { personalCiphertext: null, globalCiphertext: globalEnc } as T;
          }
          if (fn === 'ai_teacher_settings') {
            return { enabled: true, examEnabled: false, used: geminiCalls, limit: 18 } as T;
          }
          if (fn === 'ai_worker_claim') {
            return {
              claimed: true,
              topicId: 't1',
              questionId: 'q1',
              versionHash: 'hash1',
              globalKeyCiphertext: globalEnc,
              question: { id: 'q1', qtype: 'mc', body: 'Câu 1', image: null, options: [{ text: 'A' }], rows: null, answer: [0] },
            } as T;
          }
          return { saved: true } as T;
        },
      },
    });

    const first = await app.request('/api/teacher/ai/runs/t1/step', {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: `ic3_teacher_session=${TOKEN}`, 'Content-Type': 'application/json' },
      body: '{}',
    });
    expect(first.status).toBe(200);
    const firstJson = await first.json();
    expect(firstJson.step.processed).toBe(true);
    expect(firstJson.used).toBe(1);
    expect(firstJson.limit).toBe(18);
    expect(firstJson.minIntervalMs).toBe(15000);
    expect(geminiCalls).toBe(1);

    const second = await app.request('/api/teacher/ai/runs/t1/step', {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: `ic3_teacher_session=${TOKEN}`, 'Content-Type': 'application/json' },
      body: '{}',
    });
    expect(second.status).toBe(200);
    const secondJson = await second.json();
    expect(secondJson.step.processed).toBe(false);
    expect(secondJson.step.reason).toBe('cooldown');
    expect(secondJson.step.waitMs).toBeGreaterThan(0);
    expect(geminiCalls).toBe(1);
  });

  it('tests active key via POST /api/teacher/ai/key/test and reports config failures cleanly', async () => {
    const aqEnc = await encryptSecret('AQ.AbTestVertexKey12345', PEPPER);
    let failStatus: number | null = null;
    const seenUrls: string[] = [];

    const app = createApi({
      config: makeConfig(),
      formsFetch: (async (url: string | URL | Request) => {
        seenUrls.push(String(url));
        if (failStatus) {
          return new Response(JSON.stringify({ error: { message: 'Permission denied' } }), { status: failStatus });
        }
        return Response.json({ candidates: [{ content: { parts: [{ text: 'OK' }] } }] });
      }) as unknown as typeof fetch,
      db: {
        async rpc<T>(fn: string) {
          if (fn === 'ai_key_resolve_for_actor') {
            return { personalCiphertext: aqEnc, globalCiphertext: null } as T;
          }
          throw new Error('Unexpected RPC: ' + fn);
        },
      },
    });

    const ok = await app.request('/api/teacher/ai/key/test', {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: `ic3_teacher_session=${TOKEN}`, 'Content-Type': 'application/json' },
      body: '{}',
    });
    expect(ok.status).toBe(200);
    expect(await ok.json()).toEqual({ ok: true, endpoint: 'ai-studio', model: 'gemini-2.5-flash' });
    expect(seenUrls[0]).toContain('generativelanguage.googleapis.com');

    failStatus = 403;
    const bad = await app.request('/api/teacher/ai/key/test', {
      method: 'POST',
      headers: { Origin: ORIGIN, Cookie: `ic3_teacher_session=${TOKEN}`, 'Content-Type': 'application/json' },
      body: '{}',
    });
    expect(bad.status).toBe(400);
    expect(await bad.json()).toMatchObject({ ok: false, kind: 'config' });
  });

  it('sends p_kind=config to ai_worker_fail when Gemini returns 404', async () => {
    const aqEnc = await encryptSecret('AQ.AbTestFail404Key123', PEPPER);
    let failArgs: Record<string, unknown> | null = null;
    await processOneAiJob({
      config: makeConfig(),
      fetchFn: (async (url: string | URL | Request) => {
        if (String(url).includes('?pageSize=100')) return Response.json({ models: [] });
        return new Response(JSON.stringify({ error: { message: 'Not found' } }), { status: 404 });
      }) as unknown as typeof fetch,
      db: {
        async rpc<T>(fn: string, args: Record<string, unknown>) {
          if (fn === 'ai_worker_claim') {
            return {
              claimed: true,
              topicId: 't1',
              questionId: 'q1',
              versionHash: 'hash1',
              personalKeyCiphertext: aqEnc,
              question: { id: 'q1', qtype: 'mc', body: 'Câu 1', image: null, options: [{ text: 'A' }], rows: null, answer: [0] },
            } as T;
          }
          if (fn === 'ai_worker_fail') {
            failArgs = args;
            return { ok: true } as T;
          }
          throw new Error('Unexpected RPC: ' + fn);
        },
      },
    });
    expect(failArgs).toMatchObject({ p_kind: 'config', p_question_id: 'q1' });
  });
});
