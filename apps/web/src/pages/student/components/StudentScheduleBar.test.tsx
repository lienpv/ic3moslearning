// @vitest-environment jsdom
import React from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen } from '@testing-library/react';
import StudentScheduleBar from './StudentScheduleBar';
import type { StudentSchedule } from '../../../../../../packages/shared/src/tasks';

const schedule: StudentSchedule = {
  classId: 'c-410',
  className: '4.10',
  schoolId: 's1',
  schoolName: 'Trường A',
  times: [
    '07h30-08h05',
    '08h10-08h45',
    '08h55-09h30',
    '09h35-10h10',
    '10h15-10h50',
    '14h00-14h35',
    '14h40-15h15',
    '15h25-16h00',
  ],
  versions: [
    {
      name: 'HK1',
      from: '2026-09-01',
      cells: {
        '1': Array(8).fill(''),
        '2': Array(8).fill(''),
        '3': ['', '', '', '', '5.1', '4.10', '4.10', ''],
        '4': Array(8).fill(''),
        '5': Array(8).fill(''),
      },
    },
  ],
};

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

it('shows compact student class, countdown, and clock without period labels', async () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-12-30T07:05:15Z')); // Wed 14:05:15 UTC+7

  render(<StudentScheduleBar schedule={schedule} />);

  expect(screen.getByText('LỚP')).toBeTruthy();
  expect(screen.getByText('4.10')).toBeTruthy();
  expect(screen.getByText('CÒN LẠI')).toBeTruthy();
  expect(screen.getByText('69:45')).toBeTruthy();
  expect(screen.getByText('HIỆN TẠI')).toBeTruthy();
  expect(screen.getByText('14:05:15')).toBeTruthy();
  expect(screen.queryByText(/TIẾT/i)).toBeNull();
  expect(screen.queryByText(/14h00/)).toBeNull();

  await act(async () => {
    vi.advanceTimersByTime(1000);
  });
  expect(screen.getByText('69:44')).toBeTruthy();
  expect(screen.getByText('14:05:16')).toBeTruthy();
});

it('ignores other classes in the timetable and shows Ngoài giờ when student class is not active', () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-12-30T03:20:00Z')); // Wed 10:20:00 UTC+7 (5.1 is active, not 4.10)

  render(<StudentScheduleBar schedule={schedule} />);

  expect(screen.getByText('Ngoài giờ')).toBeTruthy();
  expect(screen.queryByText('5.1')).toBeNull();
  expect(screen.getByText('10:20:00')).toBeTruthy();
});

it('marks the bar urgent when remaining time is 5 minutes or less', () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-12-30T08:11:00Z')); // Wed 15:11:00 UTC+7 (4 min remaining)

  render(<StudentScheduleBar schedule={schedule} />);

  const bar = screen.getByRole('region', { name: 'Thời gian học hiện tại' });
  expect(bar.className).toContain('is-urgent');
  expect(screen.getByText('04:00')).toBeTruthy();
});
