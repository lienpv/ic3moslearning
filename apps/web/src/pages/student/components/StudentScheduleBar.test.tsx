// @vitest-environment jsdom
import React from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen } from '@testing-library/react';
import StudentScheduleBar from './StudentScheduleBar';

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

it('shows student name with class subtitle and elapsed timer counting up', async () => {
  vi.useFakeTimers();
  const base = new Date('2026-12-30T07:05:15Z');
  vi.setSystemTime(base);
  const startedAt = base.getTime() - 125_000; // 02:05 elapsed

  render(
    <StudentScheduleBar
      attemptId="a1"
      startedAt={startedAt}
      studentName="Nguyễn Minh Anh"
      className="4.10"
    />
  );

  expect(screen.getByText('Nguyễn Minh Anh')).toBeTruthy();
  expect(screen.getByText('Lớp 4.10')).toBeTruthy();
  expect(screen.getByText('THỜI GIAN LÀM BÀI')).toBeTruthy();
  expect(screen.getByText('02:05')).toBeTruthy();
  expect(screen.queryByText('HIỆN TẠI')).toBeNull();
  expect(screen.queryByText(/TIẾT/i)).toBeNull();
  expect(screen.queryByText(/CÒN LẠI/i)).toBeNull();

  await act(async () => {
    vi.advanceTimersByTime(1000);
  });
  expect(screen.getByText('02:06')).toBeTruthy();
});

it('avoids duplicating Lớp prefix, formats over one hour as HH:MM:SS, and resets on new attemptId', async () => {
  vi.useFakeTimers();
  const base = new Date('2026-12-30T07:05:00Z');
  vi.setSystemTime(base);
  const startedAt = base.getTime() - (3600 + 65) * 1000; // 01:01:05

  const view = render(
    <StudentScheduleBar
      attemptId="a1"
      startedAt={startedAt}
      studentName="Trần An"
      className="Lớp 5.2"
    />
  );
  expect(screen.getByText('Lớp 5.2')).toBeTruthy();
  expect(screen.getByText('01:01:05')).toBeTruthy();

  await act(async () => {
    vi.advanceTimersByTime(2000);
  });
  expect(screen.getByText('01:01:07')).toBeTruthy();

  view.rerender(<StudentScheduleBar attemptId="a2" studentName="Trần An" className="Lớp 5.2" />);
  expect(screen.getByText('00:00')).toBeTruthy();

  await act(async () => {
    vi.advanceTimersByTime(3000);
  });
  expect(screen.getByText('00:03')).toBeTruthy();
});

it('freezes elapsed time when paused and hides student segment when name and class are omitted', async () => {
  vi.useFakeTimers();
  const base = new Date('2026-12-30T07:05:10Z');
  vi.setSystemTime(base);
  const startedAt = base.getTime() - 45_000; // 00:45

  const view = render(<StudentScheduleBar attemptId="a1" startedAt={startedAt} />);
  expect(document.querySelector('.is-student-seg')).toBeNull();
  expect(screen.getByText('THỜI GIAN LÀM BÀI')).toBeTruthy();
  expect(screen.getByText('00:45')).toBeTruthy();

  view.rerender(<StudentScheduleBar attemptId="a1" startedAt={startedAt} paused />);
  await act(async () => {
    vi.advanceTimersByTime(5000);
  });
  expect(screen.getByText('00:45')).toBeTruthy();
});
