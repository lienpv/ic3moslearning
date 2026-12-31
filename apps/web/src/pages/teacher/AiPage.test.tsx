// @vitest-environment jsdom
import React from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import AiPage from './AiPage';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it('shows only personal key card for regular teachers and supports saving/deleting', async () => {
  const writes: { path: string; body: Record<string, unknown> }[] = [];
  vi.stubGlobal('fetch', vi.fn(async (path: string, init?: RequestInit) => {
    if (path === '/api/teacher/settings') {
      return Response.json({ school: { exam: false, ai: false }, classes: [] });
    }
    if (path === '/api/teacher/ai/settings') {
      return Response.json({
        enabled: false,
        examEnabled: false,
        used: 0,
        limit: 18,
        keyConfig: {
          isAdmin: false,
          personal: { configured: false, hint: null, updatedAt: null },
          global: { configured: true, hint: 'AIza••••GLOB', updatedAt: '2026-12-31T00:00:00Z' },
          envConfigured: false,
          activeSource: 'global',
        },
      });
    }
    if (path.startsWith('/api/teacher/ai/topics')) return Response.json([]);
    if (path === '/api/teacher/ai/key' && init?.method === 'PUT') {
      const body = JSON.parse(String(init.body));
      writes.push({ path, body });
      const configured = typeof body.apiKey === 'string' && body.apiKey.length > 0;
      return Response.json({
        isAdmin: false,
        personal: { configured, hint: configured ? 'AIza••••PERS' : null, updatedAt: configured ? '2026-12-31T00:00:00Z' : null },
        global: { configured: true, hint: 'AIza••••GLOB', updatedAt: '2026-12-31T00:00:00Z' },
        envConfigured: false,
        activeSource: configured ? 'personal' : 'global',
      });
    }
    return Response.json({});
  }));

  render(<AiPage user={{ kind: 'teacher', role: 'teacher', id: 'u1', schoolId: 's1', displayName: 'GV' }} />);
  expect(await screen.findByText('Đang dùng: Key chung hệ thống')).toBeTruthy();
  expect(screen.queryByLabelText('Gemini API key chung')).toBeNull();

  fireEvent.change(screen.getByLabelText('Gemini API key riêng'), { target: { value: 'AIzaSyPersonal1234PERS' } });
  fireEvent.click(screen.getByRole('button', { name: 'Lưu key riêng' }));

  await waitFor(() => expect(writes).toHaveLength(1));
  expect(writes[0].body).toEqual({ scope: 'personal', apiKey: 'AIzaSyPersonal1234PERS' });
  expect(await screen.findByText('Đang dùng: Key riêng của bạn')).toBeTruthy();

  fireEvent.click(screen.getByRole('button', { name: 'Xóa key riêng' }));
  await waitFor(() => expect(writes).toHaveLength(2));
  expect(writes[1].body).toEqual({ scope: 'personal', apiKey: null });
  expect(await screen.findByText('Đang dùng: Key chung hệ thống')).toBeTruthy();
});

it('shows both personal and global key cards for admin and saves global key', async () => {
  const writes: Record<string, unknown>[] = [];
  vi.stubGlobal('fetch', vi.fn(async (path: string, init?: RequestInit) => {
    if (path === '/api/teacher/settings') {
      return Response.json({ school: { exam: false, ai: false }, classes: [] });
    }
    if (path === '/api/teacher/ai/settings') {
      return Response.json({
        enabled: false,
        examEnabled: false,
        used: 0,
        limit: 18,
        keyConfig: {
          isAdmin: true,
          personal: { configured: false, hint: null, updatedAt: null },
          global: { configured: false, hint: null, updatedAt: null },
          envConfigured: false,
          activeSource: 'none',
        },
      });
    }
    if (path.startsWith('/api/teacher/ai/topics')) return Response.json([]);
    if (path === '/api/teacher/ai/key' && init?.method === 'PUT') {
      const body = JSON.parse(String(init.body));
      writes.push(body);
      return Response.json({
        isAdmin: true,
        personal: { configured: false, hint: null, updatedAt: null },
        global: { configured: true, hint: 'AIza••••9876', updatedAt: '2026-12-31T00:00:00Z' },
        envConfigured: false,
        activeSource: 'global',
      });
    }
    return Response.json({});
  }));

  render(<AiPage user={{ kind: 'teacher', role: 'admin', id: 'admin1', schoolId: 's1', displayName: 'Admin' }} />);
  expect(await screen.findByLabelText('Gemini API key chung')).toBeTruthy();
  fireEvent.change(screen.getByLabelText('Gemini API key chung'), { target: { value: 'AIzaSyGlobalKey12349876' } });
  fireEvent.click(screen.getByRole('button', { name: 'Lưu key chung' }));

  await waitFor(() => expect(writes).toHaveLength(1));
  expect(writes[0]).toEqual({ scope: 'global', apiKey: 'AIzaSyGlobalKey12349876' });
  expect(await screen.findByText('Đã lưu: AIza••••9876')).toBeTruthy();
});

it('automatically steps through running AI jobs and stops when done', async () => {
  localStorage.removeItem('ic3.ai.nextStepAt');
  let stepCalls = 0;
  vi.stubGlobal('fetch', vi.fn(async (path: string, init?: RequestInit) => {
    if (path === '/api/teacher/settings') {
      return Response.json({ school: { exam: false, ai: true }, classes: [] });
    }
    if (path === '/api/teacher/ai/settings') {
      return Response.json({
        enabled: true,
        examEnabled: false,
        used: 0,
        limit: 18,
        minIntervalMs: 15000,
        keyConfig: {
          isAdmin: true,
          personal: { configured: false, hint: null, updatedAt: null },
          global: { configured: true, hint: 'AIza••••9876', updatedAt: '2026-12-31T00:00:00Z' },
          envConfigured: false,
          activeSource: 'global',
        },
      });
    }
    if (path.startsWith('/api/teacher/ai/topics')) {
      return Response.json([
        {
          id: 't1',
          grade: 4,
          subject: 'Chủ đề 1',
          title: 'Bộ đề 1',
          kind: 'teacher',
          canRun: true,
          total: 2,
          done: 0,
          run: null,
        },
      ]);
    }
    if (path === '/api/teacher/ai/runs' && init?.method === 'POST') {
      return Response.json({ state: 'running', done: 0, total: 2, pausedReason: null, lastError: null }, { status: 202 });
    }
    if (path === '/api/teacher/ai/runs/t1/step' && init?.method === 'POST') {
      stepCalls++;
      return Response.json({
        state: 'done',
        done: 2,
        total: 2,
        used: 2,
        limit: 18,
        minIntervalMs: 15000,
        pausedReason: null,
        lastError: null,
        step: { processed: true, saved: true },
      });
    }
    return Response.json({});
  }));

  render(<AiPage user={{ kind: 'teacher', role: 'admin', id: 'admin1', schoolId: 's1', displayName: 'Admin' }} />);
  fireEvent.click(await screen.findByRole('button', { name: 'Tạo lời giải' }));
  await waitFor(() => expect(stepCalls).toBe(1), { timeout: 3000 });
  expect(await screen.findByText('Hôm nay đã dùng 2/18 lượt')).toBeTruthy();
  expect(screen.getByText('2/2')).toBeTruthy();
  expect(screen.getByText('Hoàn tất', { selector: 'span.teacher-state.ready' })).toBeTruthy();
});

it('tests the active saved API key and shows success or error message', async () => {
  let fail = false;
  vi.stubGlobal('fetch', vi.fn(async (path: string, init?: RequestInit) => {
    if (path === '/api/teacher/settings') return Response.json({ school: { exam: false, ai: false }, classes: [] });
    if (path === '/api/teacher/ai/settings') {
      return Response.json({
        enabled: false,
        examEnabled: false,
        used: 0,
        limit: 18,
        keyConfig: {
          isAdmin: false,
          personal: { configured: true, hint: 'AQ.A••••c8Cg', updatedAt: '2026-12-31T00:00:00Z' },
          global: { configured: false, hint: null, updatedAt: null },
          envConfigured: false,
          activeSource: 'personal',
        },
      });
    }
    if (path.startsWith('/api/teacher/ai/topics')) return Response.json([]);
    if (path === '/api/teacher/ai/key/test' && init?.method === 'POST') {
      if (fail) return Response.json({ ok: false, kind: 'config', error: 'API key không có quyền.' }, { status: 400 });
      return Response.json({ ok: true, endpoint: 'vertex-express', model: 'gemini-2.5-flash' });
    }
    return Response.json({});
  }));

  render(<AiPage user={{ kind: 'teacher', role: 'teacher', id: 'u1', schoolId: 's1', displayName: 'GV' }} />);
  fireEvent.click(await screen.findByRole('button', { name: 'Kiểm tra key' }));
  expect(await screen.findByText('Kết nối Gemini thành công (Vertex AI Express · gemini-2.5-flash).')).toBeTruthy();

  fail = true;
  fireEvent.click(screen.getByRole('button', { name: 'Kiểm tra key' }));
  expect(await screen.findByText('API key không có quyền.')).toBeTruthy();
});

it('renders a concise status badge and wrapped error detail for long paused errors', async () => {
  const longError = 'API key Gemini không hợp lệ hoặc không có quyền truy cập: Agent Platform API has not been used in project 130067912409 before or it is disabled.';
  vi.stubGlobal('fetch', vi.fn(async (path: string) => {
    if (path === '/api/teacher/settings') return Response.json({ school: { exam: false, ai: false }, classes: [] });
    if (path === '/api/teacher/ai/settings') {
      return Response.json({
        enabled: false,
        examEnabled: false,
        used: 0,
        limit: 18,
        keyConfig: {
          isAdmin: false,
          personal: { configured: true, hint: 'AQ.A••••c8Cg', updatedAt: '2026-12-31T00:00:00Z' },
          global: { configured: false, hint: null, updatedAt: null },
          envConfigured: false,
          activeSource: 'personal',
        },
      });
    }
    if (path.startsWith('/api/teacher/ai/topics')) {
      return Response.json([
        {
          id: 'gv17',
          grade: 5,
          subject: 'Ôn tập HK1',
          title: 'Đề cương Ôn tập HK1',
          kind: 'teacher',
          canRun: true,
          total: 45,
          done: 0,
          run: { state: 'paused', pausedReason: 'error', lastError: longError },
        },
      ]);
    }
    return Response.json({});
  }));

  render(<AiPage user={{ kind: 'teacher', role: 'teacher', id: 'u1', schoolId: 's1', displayName: 'GV' }} />);
  const badge = await screen.findByText('Tạm dừng do lỗi', { selector: 'span.teacher-state.waiting' });
  expect(badge).toBeTruthy();
  const detail = screen.getByText(longError, { selector: 'p.ai-row-error' });
  expect(detail.getAttribute('title')).toBe(longError);
});
