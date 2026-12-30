// @vitest-environment jsdom
import React from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import DatabasePage from './DatabasePage';

const adminUser = {
  kind: 'teacher' as const,
  role: 'admin' as const,
  id: 'u1',
  schoolId: 's1',
  displayName: 'Quản trị',
};

function summaryFixture(override: Record<string, any> = {}) {
  return {
    submissions_attempts: { submissions: 5, attempts: 6, drafts: 1, examLogs: 2, examStates: 0, taskReports: 1, total: 15 },
    assignments: { assignments: 3, taskReports: 1, counters: 2, total: 6 },
    attendance: { sessions: 4, marks: 20, receipts: 4, total: 28 },
    schedule_stats: { timetables: 1, periodTimes: 1, headcountNotes: 2, total: 4 },
    ai_data: { explanations: 2, usage: 1, runs: 0, jobs: 0, total: 3 },
    sessions_logs: { otherSessions: 2, loginAttempts: 1, importReceipts: 1, contentReceipts: 1, legacyRecords: 0, total: 5 },
    students_classes: { classes: 2, students: 30, enrollmentPeriods: 30, classTeachers: 2, total: 64 },
    question_bank: { programs: 3, subjects: 5, topics: 10, questions: 100, total: 118 },
    teachers: { teachers: 2, managers: 1, total: 3 },
    schools_extra: { extraSchools: 1, total: 1 },
    ...override,
  };
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it('blocks non-admin users from DatabasePage', () => {
  render(<DatabasePage user={{ ...adminUser, role: 'teacher' }} />);
  expect(screen.getByText(/chỉ dành cho Quản trị \(Admin\)/)).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Chọn dữ liệu chạy thử' })).toBeNull();
});

it('supports test preset, dependency auto-check, and typed RESET confirmation', async () => {
  const writes: { path: string; method?: string; body?: any }[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (path: string, init?: RequestInit) => {
      if (init?.method === 'POST' && path.endsWith('/reset')) {
        const body = JSON.parse(String(init.body));
        writes.push({ path, method: init.method, body });
        return Response.json({
          ok: true,
          appliedTargets: body.targets,
          deleted: {
            submissions_attempts: 15,
            assignments: 6,
            attendance: 28,
            schedule_stats: 4,
            ai_data: 3,
            sessions_logs: 5,
            students_classes: 0,
            question_bank: 0,
            teachers: 0,
            schools_extra: 0,
          },
          skippedSchools: 0,
          summary: summaryFixture({
            submissions_attempts: { submissions: 0, attempts: 0, drafts: 0, examLogs: 0, examStates: 0, taskReports: 0, total: 0 },
          }),
        });
      }
      return Response.json(summaryFixture());
    }),
  );

  render(<DatabasePage user={adminUser} />);
  await screen.findByText('Dữ liệu làm bài của học sinh');
  expect(screen.getByText('28 bản ghi')).toBeTruthy();

  // Test dependency auto-check
  fireEvent.click(screen.getByRole('checkbox', { name: 'Học sinh & Lớp học' }));
  expect((screen.getByRole('checkbox', { name: 'Dữ liệu Điểm danh' }) as HTMLInputElement).checked).toBe(true);
  expect((screen.getByRole('checkbox', { name: 'Dữ liệu Điểm danh' }) as HTMLInputElement).disabled).toBe(true);

  // Switch to safe test preset
  fireEvent.click(screen.getByRole('button', { name: 'Bỏ chọn' }));
  fireEvent.click(screen.getByRole('button', { name: 'Chọn dữ liệu chạy thử' }));
  fireEvent.click(screen.getByRole('button', { name: 'Reset dữ liệu đã chọn (6)' }));

  const dialog = await screen.findByRole('alertdialog');
  const submit = within(dialog).getByRole('button', { name: 'Xác nhận reset dữ liệu' }) as HTMLButtonElement;
  expect(submit.disabled).toBe(true);

  fireEvent.change(within(dialog).getByLabelText('Xác nhận RESET'), { target: { value: 'RESET' } });
  expect(submit.disabled).toBe(false);
  fireEvent.click(submit);

  await waitFor(() => expect(writes).toHaveLength(1));
  expect(writes[0]).toMatchObject({
    path: '/api/teacher/admin/database/reset',
    method: 'POST',
    body: {
      targets: [
        'submissions_attempts',
        'assignments',
        'attendance',
        'schedule_stats',
        'ai_data',
        'sessions_logs',
      ],
      confirm: 'RESET',
    },
  });
  expect(await screen.findByText(/Đã reset dữ liệu thành công!/)).toBeTruthy();
});
