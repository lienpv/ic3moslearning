// @vitest-environment jsdom
import React from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen } from '@testing-library/react';
import StudentScheduleBar from './StudentScheduleBar';

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

it('shows class, elapsed time counting up, and live clock without period or countdown labels', async () => {
  vi.useFakeTimers();
  const base = new Date('2026-12-30T07:05:15Z'); // 14:05:15 UTC+7
  vi.setSystemTime(base);
  const startedAt = base.getTime() - 125_000; // 02:05 elapsed

  render(<StudentScheduleBar attemptId="a1" startedAt={startedAt} className="4.10" />);

  expect(screen.getByText('LỚP')).toBeTruthy();
  expect(screen.getByText('4.10')).toBeTruthy();
  expect(screen.getByText('LÀM BÀI')).toBeTruthy();
  expect(screen.getByText('02:05')).toBeTruthy();
  expect(screen.getByText('HIỆN TẠI')).toBeTruthy();
  expect(screen.getByText('14:05:15')).toBeTruthy();
  expect(screen.queryByText(/TIẾT/i)).toBeNull();
  expect(screen.queryByText(/CÒN LẠI/i)).toBeNull();

  await act(async () => {
    vi.advanceTimersByTime(1000);
  });
  expect(screen.getByText('02:06')).toBeTruthy();
  expect(screen.getByText('14:05:16')).toBeTruthy();
});

it('formats elapsed time over one hour as HH:MM:SS and resets on new attemptId', async () => {
  vi.useFakeTimers();
  const base = new Date('2026-12-30T07:05:00Z');
  vi.setSystemTime(base);
  const startedAt = base.getTime() - (3600 + 65) * 1000; // 01:01:05

  const view = render(<StudentScheduleBar attemptId="a1" startedAt={startedAt} className="5.2" />);
  expect(screen.getByText('01:01:05')).toBeTruthy();

  await act(async () => {
    vi.advanceTimersByTime(2000);
  });
  expect(screen.getByText('01:01:07')).toBeTruthy();

  view.rerender(<StudentScheduleBar attemptId="a2" className="5.2" />);
  expect(screen.getByText('00:00')).toBeTruthy();

  await act(async () => {
    vi.advanceTimersByTime(3000);
  });
  expect(screen.getByText('00:03')).toBeTruthy();
});

it('freezes elapsed time when paused while live clock keeps ticking and hides LỚP when omitted', async () => {
  vi.useFakeTimers();
  const base = new Date('2026-12-30T07:05:10Z');
  vi.setSystemTime(base);
  const startedAt = base.getTime() - 45_000; // 00:45

  const view = render(<StudentScheduleBar attemptId="a1" startedAt={startedAt} />);
  expect(screen.queryByText('LỚP')).toBeNull();
  expect(screen.getByText('00:45')).toBeTruthy();
  expect(screen.getByText('14:05:10')).toBeTruthy();

  view.rerender(<StudentScheduleBar attemptId="a1" startedAt={startedAt} paused />);
  await act(async () => {
    vi.advanceTimersByTime(5000);
  });
  expect(screen.getByText('00:45')).toBeTruthy();
  expect(screen.getByText('14:05:15')).toBeTruthy();
});
