// @vitest-environment jsdom
import React from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import PermissionsPage from './PermissionsPage';

const adminUser = {
  kind: 'teacher' as const,
  role: 'admin' as const,
  id: 'u1',
  schoolId: 's1',
  displayName: 'Quản trị',
};

const schoolsFixture = {
  canManage: true,
  currentSchoolId: 's1',
  schools: [
    {
      id: 's1',
      parentId: null,
      parentName: null,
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
      branchCount: 0,
      createdAt: '2026-12-01T00:00:00Z',
    },
  ],
};

const usersFixture = {
  currentUserId: 'u1',
  users: [
    {
      id: 'u1',
      username: 'admin',
      displayName: 'Quản trị',
      role: 'admin' as const,
      permissions: {},
      active: true,
      mustChangePassword: false,
      schoolId: 's1',
      schoolIds: ['s1'],
      classes: 1,
      hasHistory: true,
    },
    {
      id: 'u2',
      username: 'gv.lan',
      displayName: 'Cô Lan',
      role: 'teacher' as const,
      permissions: {},
      active: true,
      mustChangePassword: false,
      schoolId: 's1',
      schoolIds: ['s1'],
      classes: 0,
      hasHistory: false,
    },
  ],
};

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it('blocks non-admin users from accessing permissions page', () => {
  render(
    <MemoryRouter>
      <PermissionsPage user={{ ...adminUser, role: 'manager' }} />
    </MemoryRouter>,
  );
  expect(screen.getByText(/chỉ dành cho Quản trị \(Admin\)/)).toBeTruthy();
});

it('auto-fills manager defaults and saves granular permissions', async () => {
  const writes: { path: string; method?: string; body?: any }[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (path: string, init?: RequestInit) => {
      if (init?.method === 'PUT') {
        writes.push({ path, method: init.method, body: JSON.parse(String(init.body)) });
        return Response.json({ id: 'u2' });
      }
      if (path === '/api/teacher/schools') return Response.json(schoolsFixture);
      return Response.json(usersFixture);
    }),
  );

  render(
    <MemoryRouter>
      <PermissionsPage user={adminUser} />
    </MemoryRouter>,
  );
  await screen.findByText('Cô Lan');

  const adminRow = screen.getByText('Quản trị').closest('tr')!;
  expect(within(adminRow).getByText('Toàn quyền hệ thống')).toBeTruthy();
  expect(within(adminRow).getByText('Toàn hệ thống')).toBeTruthy();

  const row = screen.getByText('Cô Lan').closest('tr')!;
  fireEvent.click(within(row).getByRole('button', { name: 'Phân quyền' }));
  const dialog = screen.getByRole('dialog');

  // Teacher defaults: classes, login, bank, reports = true; schools, teachers = false
  expect((within(dialog).getByLabelText(/Quản lý Trường\/Trung tâm/) as HTMLInputElement).checked).toBe(false);
  expect((within(dialog).getByLabelText(/Quản lý Giáo viên/) as HTMLInputElement).checked).toBe(false);
  expect((within(dialog).getByLabelText(/Quản lý Lớp học & Học sinh/) as HTMLInputElement).checked).toBe(true);
  expect((within(dialog).getByLabelText(/Quản lý chế độ Đăng nhập HS/) as HTMLInputElement).checked).toBe(true);
  expect((within(dialog).getByLabelText(/Quản lý Ngân hàng đề chung/) as HTMLInputElement).checked).toBe(true);
  expect((within(dialog).getByLabelText(/Xem Thống kê – Báo cáo toàn trường/) as HTMLInputElement).checked).toBe(true);

  fireEvent.change(within(dialog).getByLabelText('Vai trò tài khoản'), {
    target: { value: 'manager' },
  });

  // Manager default: manage_schools is false, manage_teachers is true
  const schoolsPerm = within(dialog).getByLabelText(/Quản lý Trường\/Trung tâm/) as HTMLInputElement;
  const teachersPerm = within(dialog).getByLabelText(/Quản lý Giáo viên/) as HTMLInputElement;
  expect(schoolsPerm.checked).toBe(false);
  expect(teachersPerm.checked).toBe(true);

  fireEvent.click(schoolsPerm);
  expect(schoolsPerm.checked).toBe(true);

  fireEvent.click(within(dialog).getByRole('button', { name: 'Lưu phân quyền' }));
  await waitFor(() => expect(writes).toHaveLength(1));
  expect(writes[0]).toMatchObject({
    path: '/api/teacher/users/u2',
    method: 'PUT',
    body: {
      role: 'manager',
      permissions: {
        manage_schools: true,
        manage_teachers: true,
        manage_classes: true,
        manage_login: true,
        manage_bank: true,
        view_reports: true,
      },
      schoolIds: ['s1'],
    },
  });
});
