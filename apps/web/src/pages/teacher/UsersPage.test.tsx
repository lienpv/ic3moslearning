// @vitest-environment jsdom
import React from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import UsersPage from './UsersPage';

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
      role: 'admin' as const,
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

it('blocks non-admin teachers from managing user accounts', () => {
  render(<UsersPage user={{ ...adminUser, role: 'teacher' }} />);
  expect(
    screen.getByText(/chỉ dành cho Quản trị \(Admin\)/),
  ).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Thêm giáo viên' })).toBeNull();
});

it('allows admin to create a multi-school teacher and view the temporary password', async () => {
  const writes: { path: string; method?: string; body?: any }[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (path: string, init?: RequestInit) => {
      if (init?.method && init.method !== 'GET') {
        writes.push({
          path,
          method: init.method,
          body: init.body ? JSON.parse(String(init.body)) : undefined,
        });
        if (path === '/api/teacher/users' && init.method === 'POST') {
          return Response.json(
            {
              id: 'u3',
              username: 'gv.minh',
              displayName: 'Thầy Minh',
              temporaryPassword: 'IC3-TestPass',
            },
            { status: 201 },
          );
        }
        return init.method === 'DELETE'
          ? new Response(null, { status: 204 })
          : Response.json({ id: 'u2' });
      }
      if (path === '/api/teacher/schools') return Response.json(schoolsFixture);
      return Response.json(usersFixture);
    }),
  );

  render(<UsersPage user={adminUser} />);
  await screen.findByText('Cô Lan');

  fireEvent.click(screen.getByRole('button', { name: 'Thêm giáo viên' }));
  const dialog = screen.getByRole('dialog');
  fireEvent.change(within(dialog).getByLabelText('Họ và tên giáo viên'), {
    target: { value: 'Thầy Minh' },
  });
  fireEvent.change(within(dialog).getByLabelText('Tên đăng nhập'), {
    target: { value: 'gv.minh' },
  });
  fireEvent.click(within(dialog).getByLabelText(/Cơ sở 2/));
  fireEvent.click(within(dialog).getByRole('button', { name: 'Tạo tài khoản' }));

  await waitFor(() => expect(writes).toHaveLength(1));
  expect(writes[0]).toMatchObject({
    path: '/api/teacher/users',
    method: 'POST',
    body: {
      username: 'gv.minh',
      displayName: 'Thầy Minh',
      role: 'teacher',
      schoolIds: ['s1', 's2'],
    },
  });
  expect(await screen.findByText('IC3-TestPass')).toBeTruthy();
});
