import { describe, expect, it } from 'vitest';
import { createApi } from '../../functions/api/app';
import { hashSecret, verifySecret } from '../../functions/_shared/password';

const PEPPER = 'test-pepper-value-at-least-32-chars-long';
const TOKEN = 'a'.repeat(64);
const CLASS_ID = '11111111-1111-4111-8111-111111111111';
const STUDENT_1 = '22222222-2222-4222-8222-222222222222';
const STUDENT_2 = '33333333-3333-4333-8333-333333333333';
const TEACHER_ID = '44444444-4444-4444-8444-444444444444';

function makeConfig() {
  return {
    appOrigin: 'https://school.example',
    supabaseUrl: 'https://school.supabase.co',
    serviceRoleKey: 'unused',
    secretPepper: PEPPER,
  };
}

describe('custom shared PIN reset routes', () => {
  it('accepts a custom 4-digit PIN on single-student reset, never sends plaintext to DB, and replays idempotently', async () => {
    const previousHash = await hashSecret('9999', PEPPER);
    const rpcCalls: { fn: string; args: Record<string, unknown> }[] = [];
    let receipt: Record<string, unknown> | null = null;

    const app = createApi({
      config: makeConfig(),
      db: {
        async rpc<T>(fn: string, args: Record<string, unknown>) {
          rpcCalls.push({ fn, args });
          if (fn === 'auth_session') {
            return {
              kind: 'teacher',
              id: TEACHER_ID,
              schoolId: 'school-1',
              displayName: 'GV',
              mustChangePassword: false,
            } as T;
          }
          if (fn === 'teacher_roster_context') {
            return {
              actorId: TEACHER_ID,
              receipt,
              secret: { pinHash: previousHash, classId: CLASS_ID },
            } as T;
          }
          if (fn === 'teacher_roster_write') {
            const result = {
              id: STUDENT_1,
              _pins: [{ id: STUDENT_1, classId: CLASS_ID, index: 0, counter: 0 }],
            };
            receipt = result;
            return result as T;
          }
          throw new Error('Unexpected RPC: ' + fn);
        },
      },
    });

    const requestId = crypto.randomUUID();
    const first = await app.request(`/api/teacher/students/${STUDENT_1}/pin/reset`, {
      method: 'POST',
      headers: {
        Origin: 'https://school.example',
        Cookie: `ic3_teacher_session=${TOKEN}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ requestId, pin: '2468' }),
    });
    expect(first.status).toBe(200);
    expect(await first.json()).toEqual({ id: STUDENT_1, pin: '2468' });

    const writeCall = rpcCalls.find(c => c.fn === 'teacher_roster_write');
    expect(writeCall).toBeTruthy();
    const writeInput = writeCall!.args.p_input as Record<string, unknown>;
    expect('pin' in writeInput).toBe(false);
    expect(writeInput.previousHash).toBe(previousHash);
    expect(await verifySecret('2468', String(writeInput.pinHash), PEPPER)).toBe(true);

    const replay = await app.request(`/api/teacher/students/${STUDENT_1}/pin/reset`, {
      method: 'POST',
      headers: {
        Origin: 'https://school.example',
        Cookie: `ic3_teacher_session=${TOKEN}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ requestId, pin: '2468' }),
    });
    expect(replay.status).toBe(200);
    expect(await replay.json()).toEqual({ id: STUDENT_1, pin: '2468' });
    expect(rpcCalls.filter(c => c.fn === 'teacher_roster_write')).toHaveLength(1);
  });

  it('rejects invalid custom PIN values with 400', async () => {
    const app = createApi({
      config: makeConfig(),
      db: {
        async rpc<T>() {
          return {
            kind: 'teacher',
            id: TEACHER_ID,
            schoolId: 'school-1',
            displayName: 'GV',
            mustChangePassword: false,
          } as T;
        },
      },
    });

    for (const badPin of ['123', 'abcd', '12345', 2468]) {
      const res = await app.request(`/api/teacher/students/${STUDENT_1}/pin/reset`, {
        method: 'POST',
        headers: {
          Origin: 'https://school.example',
          Cookie: `ic3_teacher_session=${TOKEN}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ pin: badPin }),
      });
      expect(res.status).toBe(400);
    }
  });

  it('hashes a custom shared PIN with unique salts for multiple students on /api/classes/:id/pins/reset', async () => {
    let savedPins: { studentId: string; pinHash: string }[] = [];
    const app = createApi({
      config: makeConfig(),
      db: {
        async rpc<T>(fn: string, args: Record<string, unknown>) {
          if (fn === 'auth_session') {
            return {
              kind: 'teacher',
              id: TEACHER_ID,
              schoolId: 'school-1',
              displayName: 'GV',
              mustChangePassword: false,
            } as T;
          }
          if (fn === 'teacher_can_manage_class') return { ok: true } as T;
          if (fn === 'teacher_reset_pins') {
            savedPins = args.p_pins as { studentId: string; pinHash: string }[];
            return [
              { studentId: STUDENT_1, fullName: 'Học sinh 1' },
              { studentId: STUDENT_2, fullName: 'Học sinh 2' },
            ] as T;
          }
          throw new Error('Unexpected RPC: ' + fn);
        },
      },
    });

    const res = await app.request(`/api/classes/${CLASS_ID}/pins/reset`, {
      method: 'POST',
      headers: {
        Origin: 'https://school.example',
        Cookie: `ic3_teacher_session=${TOKEN}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ studentIds: [STUDENT_1, STUDENT_2], pin: '2468' }),
    });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual([
      { studentId: STUDENT_1, fullName: 'Học sinh 1', pin: '2468' },
      { studentId: STUDENT_2, fullName: 'Học sinh 2', pin: '2468' },
    ]);
    expect(savedPins).toHaveLength(2);
    expect(savedPins[0].pinHash).not.toBe(savedPins[1].pinHash);
    expect(await verifySecret('2468', savedPins[0].pinHash, PEPPER)).toBe(true);
    expect(await verifySecret('2468', savedPins[1].pinHash, PEPPER)).toBe(true);
  });
});
