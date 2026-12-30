// @vitest-environment jsdom
import React from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import SchoolsPage from './SchoolsPage';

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
      address: '123 Lê Lợi',
      phone: '0901112222',
      note: 'Cơ sở chính',
      aiEnabled: false,
      examEnabled: false,
      teachers: 2,
      classes: 4,
      students: 120,
      branchCount: 1,
      createdAt: '2026-12-01T00:00:00Z',
    },
    {
      id: 's1b',
      parentId: 's1',
      parentName: 'Tiểu học Nguyễn Trãi',
      name: 'Cơ sở 2',
      code: 'TH-NT-2',
      address: '78 Pasteur',
      phone: '0909998888',
      note: '',
      aiEnabled: false,
      examEnabled: false,
      teachers: 1,
      classes: 2,
      students: 60,
      branchCount: 0,
      createdAt: '2026-12-01T01:00:00Z',
    },
    {
      id: 's2',
      parentId: null,
      parentName: null,
      name: 'Trung tâm Tin học',
      code: 'TT-TH',
      address: '45 Trần Hưng Đạo',
      phone: '0903334444',
      note: '',
      aiEnabled: false,
      examEnabled: false,
      teachers: 0,
      classes: 0,
      students: 0,
      branchCount: 0,
      createdAt: '2026-12-02T00:00:00Z',
    },
  ],
};

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it('renders parent-branch hierarchy, creates a branch, and deletes unused schools', async () => {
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
        return init.method === 'DELETE' ? new Response(null, { status: 204 }) : Response.json({ id: 's3' });
      }
      return Response.json(schoolsFixture);
    }),
  );

  render(<SchoolsPage />);
  await screen.findByText('Tiểu học Nguyễn Trãi');

  const currentRow = screen.getByText('Tiểu học Nguyễn Trãi').closest('tr')!;
  expect(within(currentRow).getByText('Trường hiện tại')).toBeTruthy();
  expect(within(currentRow).getByText('6 lớp · 180 học sinh')).toBeTruthy();
  expect((within(currentRow).getByRole('button', { name: 'Xóa' }) as HTMLButtonElement).disabled).toBe(true);

  const branchRow = screen.getByText('Cơ sở 2').closest('tr')!;
  expect(within(branchRow).getByText('Phân hiệu')).toBeTruthy();

  fireEvent.click(within(currentRow).getByRole('button', { name: 'Chi nhánh' }));
  const createDialog = screen.getByRole('dialog');
  expect((within(createDialog).getByLabelText('Trường cha') as HTMLSelectElement).value).toBe('s1');
  fireEvent.change(within(createDialog).getByLabelText('Tên trường/trung tâm'), { target: { value: 'Cơ sở 3' } });
  fireEvent.change(within(createDialog).getByLabelText('Mã trường/trung tâm'), { target: { value: 'TH-NT-3' } });
  fireEvent.click(within(createDialog).getByRole('button', { name: 'Thêm mới' }));
  await waitFor(() => expect(writes).toHaveLength(1));
  expect(writes[0]).toMatchObject({
    path: '/api/teacher/schools',
    method: 'POST',
    body: { parentId: 's1', name: 'Cơ sở 3', code: 'TH-NT-3' },
  });

  const unusedRow = screen.getByText('Trung tâm Tin học').closest('tr')!;
  fireEvent.click(within(unusedRow).getByRole('button', { name: 'Xóa' }));
  fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Xác nhận xóa' }));
  await waitFor(() => expect(writes).toHaveLength(2));
  expect(writes[1]).toMatchObject({ path: '/api/teacher/schools/s2', method: 'DELETE' });
});

it('shows read-only school info and student login link for non-admin teachers', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () =>
      Response.json({
        canManage: false,
        currentSchoolId: 's1',
        schools: [schoolsFixture.schools[0]],
      }),
    ),
  );
  render(<SchoolsPage />);
  await screen.findByText('Tiểu học Nguyễn Trãi');
  expect(screen.getByRole('button', { name: 'Link HS' })).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Thêm trường/trung tâm' })).toBeNull();
  expect(screen.queryByRole('button', { name: 'Thêm giáo viên' })).toBeNull();
  expect(screen.queryByRole('button', { name: 'Giáo viên' })).toBeNull();
  expect(screen.queryByRole('button', { name: 'Sửa' })).toBeNull();
  expect(screen.queryByRole('button', { name: 'Xóa' })).toBeNull();
});

it('lets admin quickly add a teacher for a specific branch from Schools page', async () => {
  const writes: { path: string; method?: string; body?: any }[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (path: string, init?: RequestInit) => {
      if (init?.method === 'POST' && path === '/api/teacher/users') {
        writes.push({ path, method: init.method, body: JSON.parse(String(init.body)) });
        return Response.json(
          {
            id: 'u-new',
            username: 'gv.nhanh',
            displayName: 'Cô Nhanh',
            temporaryPassword: 'IC3-QuickPass',
          },
          { status: 201 },
        );
      }
      return Response.json(schoolsFixture);
    }),
  );

  render(<SchoolsPage />);
  await screen.findByText('Cơ sở 2');

  const branchRow = screen.getByText('Cơ sở 2').closest('tr')!;
  fireEvent.click(within(branchRow).getByRole('button', { name: 'Giáo viên' }));
  const dialog = screen.getByRole('dialog');
  fireEvent.change(within(dialog).getByLabelText('Họ và tên giáo viên'), {
    target: { value: 'Cô Nhanh' },
  });
  fireEvent.change(within(dialog).getByLabelText('Tên đăng nhập'), {
    target: { value: 'gv.nhanh' },
  });
  fireEvent.click(within(dialog).getByRole('button', { name: 'Tạo tài khoản' }));

  await waitFor(() => expect(writes).toHaveLength(1));
  expect(writes[0]).toMatchObject({
    path: '/api/teacher/users',
    method: 'POST',
    body: {
      username: 'gv.nhanh',
      displayName: 'Cô Nhanh',
      schoolIds: ['s1b'],
    },
  });
  expect(within(dialog).queryByLabelText('Vai trò tài khoản')).toBeNull();
  expect(await screen.findByText('IC3-QuickPass')).toBeTruthy();
});
