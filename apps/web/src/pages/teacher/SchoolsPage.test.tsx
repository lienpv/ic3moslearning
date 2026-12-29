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
      createdAt: '2026-12-01T00:00:00Z',
    },
    {
      id: 's2',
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
      createdAt: '2026-12-02T00:00:00Z',
    },
  ],
};

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it('allows admin to search, create, edit, and delete unused schools', async () => {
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
  expect((within(currentRow).getByRole('button', { name: 'Xóa' }) as HTMLButtonElement).disabled).toBe(true);

  fireEvent.click(screen.getByRole('button', { name: 'Thêm trường/trung tâm' }));
  const createDialog = screen.getByRole('dialog');
  fireEvent.change(within(createDialog).getByLabelText('Tên trường/trung tâm'), { target: { value: 'TH Lê Quý Đôn' } });
  fireEvent.change(within(createDialog).getByLabelText('Mã trường/trung tâm'), { target: { value: 'TH-LQD' } });
  fireEvent.click(within(createDialog).getByRole('button', { name: 'Thêm mới' }));
  await waitFor(() => expect(writes).toHaveLength(1));
  expect(writes[0]).toMatchObject({ path: '/api/teacher/schools', method: 'POST', body: { name: 'TH Lê Quý Đôn', code: 'TH-LQD' } });

  const unusedRow = screen.getByText('Trung tâm Tin học').closest('tr')!;
  fireEvent.click(within(unusedRow).getByRole('button', { name: 'Xóa' }));
  fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Xác nhận xóa' }));
  await waitFor(() => expect(writes).toHaveLength(2));
  expect(writes[1]).toMatchObject({ path: '/api/teacher/schools/s2', method: 'DELETE' });
});

it('shows read-only school info for non-admin teachers', async () => {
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
  expect(screen.queryByRole('button', { name: 'Thêm trường/trung tâm' })).toBeNull();
  expect(screen.queryByRole('button', { name: 'Sửa' })).toBeNull();
  expect(screen.queryByRole('button', { name: 'Xóa' })).toBeNull();
});
