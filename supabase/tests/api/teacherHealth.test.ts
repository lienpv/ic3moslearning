import { expect, it, vi } from 'vitest';
import { createApi } from '../../functions/api/app';
import { logSkip } from '../../functions/api/lib/log';
import type { ApiDb } from '../../functions/_shared/db';

const config = {
  appOrigin: 'http://localhost:5173',
  secretPepper: 'x'.repeat(40),
  supabaseUrl: 'http://127.0.0.1:65421',
  serviceRoleKey: 'test'
};

it('logs structured skip events while redacting secret-like fields', () => {
  const spy = vi.spyOn(console, 'warn').mockImplementation(() => {});
  logSkip('submit_replay_already_done', { topicId: 't1', attemptId: 'a1', token: 'SECRET', pin: '0012' });
  expect(spy).toHaveBeenCalledOnce();
  const payload = JSON.parse(String(spy.mock.calls[0][0]));
  expect(payload).toMatchObject({ level: 'warn', event: 'skip', reason: 'submit_replay_already_done', topicId: 't1', attemptId: 'a1' });
  expect(payload.token).toBeUndefined();
  expect(payload.pin).toBeUndefined();
  spy.mockRestore();
});

it('requires authentication on GET /api/teacher/health and returns RPC report', async () => {
  const report = {
    checkedAt: '2026-12-28T05:00:00Z',
    day: '2026-12-28',
    summary: { classes: 2, students: 40, topics: 5, readyTopics: 3, notReadyTopics: 2, questions: 30, submissions: 10, cancelledSubmissions: 0 },
    issues: [{ code: 'TOPIC_NO_QUESTIONS', severity: 'warning', topicId: 't1', message: 'Bộ đề trống', remediation: 'Thêm câu hỏi' }]
  };
  const db: ApiDb = {
    async rpc<T>(name: string) {
      if (name === 'teacher_health_check') return report as T;
      throw Error('UNAUTHENTICATED');
    }
  };
  const app = createApi({ db, config });
  expect((await app.request('/api/teacher/health')).status).toBe(401);
  const res = await app.request('/api/teacher/health', { headers: { Cookie: 'ic3_session=' + 'a'.repeat(64) } });
  expect(res.status).toBe(200);
  expect(await res.json()).toEqual(report);
});
