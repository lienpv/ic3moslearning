// @vitest-environment jsdom
import React from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import TeachersPage from './TeachersPage';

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
      branchCount: 1,
      createdAt: '2026-12-01T00:00:00Z',
    },
    {
      id: 's2',
      parentId: 's1',
      parentName: 'Tiểu học Nguyễn Trãi',
      name: 'Cơ sở 2',
      code: 'TH-NT-2',
      address: '',
      phone: '',
      note: '',
      aiEnabled: false,
      examEnabled: false,
      teachers: 1,
      classes: 1,
      students: 25,
      branchCount: 0,
      createdAt: '2026-12-02T00:00:00Z',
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
      phone: '',
      note: '',
      role: 'admin' as const,
      active: true,
      mustChangePassword: false,
      schoolId: 's1',
      schoolIds: ['s1'],
      classes: 0,
      hasHistory: true,
    },
    {
      id: 'u2',
      username: 'gv.lan',
      displayName: 'Cô Lan',
      phone: '0901234567',
      note: 'Tổ Tin học',
      role: 'teacher' as const,
      active: true,
      mustChangePassword: true,
      schoolId: 's1',
      schoolIds: ['s1', 's2'],
      classes: 0,
      hasHistory: false,
    },
  ],
};

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it('blocks regular teachers without manage_teachers permission', () => {
  render(<TeachersPage user={{ ...adminUser, role: 'teacher' }} />);
  expect(screen.getByText(/chưa được cấp quyền quản lý danh sách giáo viên/)).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Thêm giáo viên' })).toBeNull();
});

it('allows creating a teacher without role selector and displays temporary password', async () => {
  const writes: { path: string; method?: string; body?: any }[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (path: string, init?: RequestInit) => {
      if (init?.method === 'POST' && path === '/api/teacher/users') {
        writes.push({ path, method: init.method, body: JSON.parse(String(init.body)) });
        return Response.json(
          {
            id: 'u3',
            username: 'gv.minh',
            displayName: 'Thầy Minh',
            temporaryPassword: 'IC3-TeacherPass',
          },
          { status: 201 },
        );
      }
      if (path === '/api/teacher/schools') return Response.json(schoolsFixture);
      return Response.json(usersFixture);
    }),
  );

  render(<TeachersPage user={adminUser} />);
  await screen.findByText('Cô Lan');
  expect(screen.queryByText('@admin')).toBeNull();
  expect(screen.queryByText('Quản trị')).toBeNull();

  fireEvent.click(screen.getByRole('button', { name: 'Thêm giáo viên' }));
  const dialog = screen.getByRole('dialog');
  expect(within(dialog).queryByLabelText('Vai trò tài khoản')).toBeNull();

  fireEvent.change(within(dialog).getByLabelText('Họ và tên giáo viên'), {
    target: { value: 'Thầy Minh' },
  });
  fireEvent.change(within(dialog).getByLabelText('Số điện thoại giáo viên'), {
    target: { value: '0987654321' },
  });
  fireEvent.change(within(dialog).getByLabelText('Tên đăng nhập'), {
    target: { value: 'gv.minh' },
  });
  fireEvent.change(within(dialog).getByLabelText('Ghi chú giáo viên'), {
    target: { value: 'GV mới' },
  });
  fireEvent.click(within(dialog).getByLabelText(/Cơ sở 2/));
  fireEvent.click(within(dialog).getByRole('button', { name: 'Tạo giáo viên' }));

  await waitFor(() => expect(writes).toHaveLength(1));
  expect(writes[0]).toMatchObject({
    path: '/api/teacher/users',
    method: 'POST',
    body: {
      username: 'gv.minh',
      displayName: 'Thầy Minh',
      phone: '0987654321',
      note: 'GV mới',
      schoolIds: ['s1', 's2'],
    },
  });
  expect(writes[0].body.role).toBeUndefined();
  expect(await screen.findByText('IC3-TeacherPass')).toBeTruthy();
});
