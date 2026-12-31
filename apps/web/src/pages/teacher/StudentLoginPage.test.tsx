// @vitest-environment jsdom
import React from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import StudentLoginPage from './StudentLoginPage';

const adminUser = {
  kind: 'teacher' as const,
  role: 'admin' as const,
  id: 'u1',
  schoolId: 's1',
  displayName: 'Quản trị',
};

const schools = [
  {
    id: 's1',
    name: 'Tiểu học Nguyễn Trãi',
    code: 'TH-NT',
    address: '',
    phone: '',
    note: '',
    aiEnabled: false,
    examEnabled: false,
    teachers: 2,
    classes: 2,
    students: 50,
    createdAt: '2026-12-01T00:00:00Z',
  },
];

const classes = [
  {
    id: 'c1',
    name: '4.1',
    grade: 4,
    note: '',
    locked: true,
    loginMode: 'attendance' as const,
    students: 25,
    schoolId: 's1',
    schoolName: 'Tiểu học Nguyễn Trãi',
    teacherName: 'Cô Lan',
  },
  {
    id: 'c2',
    name: '4.2',
    grade: 4,
    note: '',
    locked: false,
    loginMode: 'pin' as const,
    students: 25,
    schoolId: 's1',
    schoolName: 'Tiểu học Nguyễn Trãi',
    teacherName: 'Cô Lan',
  },
];

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it('switches a class directly between attendance and PIN without alert dialog', async () => {
  const writes: { path: string; method?: string; body?: any }[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (path: string, init?: RequestInit) => {
      writes.push({ path, method: init?.method, body: init?.body ? JSON.parse(String(init.body)) : undefined });
      return Response.json({ updated: 1, loginMode: 'pin' });
    }),
  );

  render(<StudentLoginPage user={adminUser} classes={classes} schools={schools} />);
  const group = screen.getByRole('group', { name: 'Chế độ đăng nhập lớp 4.1' });
  fireEvent.click(within(group).getByRole('button', { name: 'Mã PIN' }));

  await waitFor(() => expect(writes).toHaveLength(1));
  expect(writes[0]).toMatchObject({
    path: '/api/teacher/login-modes',
    method: 'PUT',
    body: { classIds: ['c1'], loginMode: 'pin' },
  });
});

it('requires confirmation alert dialog before enabling free login mode', async () => {
  const writes: { path: string; method?: string; body?: any }[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (path: string, init?: RequestInit) => {
      writes.push({ path, method: init?.method, body: init?.body ? JSON.parse(String(init.body)) : undefined });
      return Response.json({ updated: 1, loginMode: 'free' });
    }),
  );

  render(<StudentLoginPage user={adminUser} classes={classes} schools={schools} />);
  const group = screen.getByRole('group', { name: 'Chế độ đăng nhập lớp 4.1' });
  fireEvent.click(within(group).getByRole('button', { name: 'Tự do' }));

  const alert = await screen.findByRole('alertdialog');
  expect(writes).toHaveLength(0);
  expect(within(alert).getByText(/không cần chờ điểm danh và không cần nhập mã PIN/)).toBeTruthy();

  fireEvent.click(within(alert).getByRole('button', { name: 'Xác nhận bật tự do' }));
  await waitFor(() => expect(writes).toHaveLength(1));
  expect(writes[0]).toMatchObject({
    path: '/api/teacher/login-modes',
    method: 'PUT',
    body: { classIds: ['c1'], loginMode: 'free' },
  });
});

it('supports resetting a shared custom PIN from bulk actions on StudentLoginPage', async () => {
  const calls: { path: string; body: Record<string, unknown> }[] = [];
  const students = [
    { id: 'st1', classId: 'c1', externalId: '01', fullName: 'Học sinh A', note: '' },
    { id: 'st2', classId: 'c1', externalId: '02', fullName: 'Học sinh B', note: '' },
    { id: 'st3', classId: 'c2', externalId: '03', fullName: 'Học sinh C', note: '' },
  ];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (path: string, init?: RequestInit) => {
      const body = init?.body ? JSON.parse(String(init.body)) : {};
      calls.push({ path, body });
      return Response.json({ id: path.split('/')[4], pin: body.pin });
    }),
  );

  render(
    <StudentLoginPage
      user={adminUser}
      classes={classes}
      students={students}
      schools={schools}
    />,
  );

  fireEvent.click(screen.getByLabelText('Chọn tất cả lớp'));
  fireEvent.click(screen.getByRole('button', { name: 'Thao tác hàng loạt (2)' }));
  fireEvent.click(await screen.findByRole('menuitem', { name: 'Đặt lại mã PIN (2 lớp · 3 HS)' }));
  fireEvent.click(await screen.findByRole('radio', { name: /Thiết lập mã PIN chung/ }));
  fireEvent.change(screen.getByLabelText('Mã PIN chung 4 số'), { target: { value: '2468' } });
  fireEvent.click(screen.getByRole('button', { name: 'Xác nhận đặt lại PIN (3 HS)' }));

  await waitFor(() => expect(calls).toHaveLength(3));
  expect(calls.every(c => c.path.endsWith('/pin/reset') && c.body.pin === '2468')).toBe(true);
});
