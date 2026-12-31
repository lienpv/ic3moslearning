// @vitest-environment jsdom
import React from 'react';
import { beforeAll, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react';
import AiBox from './components/AiBox';
import { clearAiExplanationCache } from '../../lib/aiCache';

beforeAll(() => {
  Object.defineProperty(HTMLDialogElement.prototype, 'showModal', {
    configurable: true,
    value: function (this: HTMLDialogElement) { this.open = true; }
  });
  Object.defineProperty(HTMLDialogElement.prototype, 'close', {
    configurable: true,
    value: function (this: HTMLDialogElement) { this.open = false; }
  });
});

afterEach(() => { cleanup(); clearAiExplanationCache(); vi.unstubAllGlobals(); });

it('shows AI button when allowed, notifies without calling fetch when unavailable, and loads explanation when available', async () => {
  const fetchMock = vi.fn(async () => Response.json({
    summary: 'Hãy nghĩ đến **thiết bị nhập**',
    detail: '- Chuột dùng để điều khiển con trỏ\n- Màn hình dùng để hiển thị',
    answer: 'Chuột'
  }));
  vi.stubGlobal('fetch', fetchMock);
  const view = render(<AiBox questionId="q1" attemptId="a1" versionId="v1" available={false} allowed={false} />);
  expect(view.container.textContent).toBe('');

  view.rerender(<AiBox questionId="q1" attemptId="a1" versionId="v1" available={false} allowed={true} />);
  fireEvent.click(screen.getByRole('button', { name: /AI/i }));
  expect(await screen.findByText(/chưa được tạo lời giải AI/i)).toBeTruthy();
  expect(fetchMock).not.toHaveBeenCalled();

  view.rerender(<AiBox questionId="q1" attemptId="a1" versionId="v1" available={true} allowed={true} />);
  expect(screen.queryByText(/chưa được tạo lời giải AI/i)).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: /AI/i }));
  await screen.findByText(/thiết bị nhập/);
  expect(fetchMock).toHaveBeenCalledTimes(1);

  fireEvent.click(screen.getByRole('button', { name: 'Xem chi tiết' }));
  const detail = await screen.findByText(/điều khiển con trỏ/);
  const answer = screen.getByRole('heading', { name: 'Đáp án' });
  expect(detail.compareDocumentPosition(answer) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

  // Turning AI off (e.g. exam mode enabled) removes button, card, and dialog immediately.
  view.rerender(<AiBox questionId="q1" attemptId="a1" versionId="v1" available={true} allowed={false} />);
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  expect(screen.queryByText(/thiết bị nhập/)).toBeNull();
});

it('caches explanations by versionId across retries, invalidates on version change, and purges sessionStorage on exam mode', async () => {
  let version = 'v1';
  const fetchMock = vi.fn(async () => Response.json({
    summary: `Gợi ý bản ${version}`,
    detail: `Chi tiết bản ${version}`,
    answer: `Đáp án ${version}`
  }));
  vi.stubGlobal('fetch', fetchMock);

  const view = render(<AiBox questionId="q2" attemptId="a1" versionId="v1" available={true} allowed={true} />);
  fireEvent.click(screen.getByRole('button', { name: /AI/i }));
  expect(await screen.findByText('Gợi ý bản v1')).toBeTruthy();
  expect(fetchMock).toHaveBeenCalledTimes(1);
  expect(sessionStorage.getItem('ic3-ai-exp:v1:q2')).toBeTruthy();

  // New attempt with same versionId starts collapsed, then serves from sessionStorage with 0 extra fetch.
  view.rerender(<AiBox questionId="q2" attemptId="a2" versionId="v1" available={true} allowed={true} />);
  expect(screen.queryByText('Gợi ý bản v1')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: /AI/i }));
  expect(await screen.findByText('Gợi ý bản v1')).toBeTruthy();
  expect(fetchMock).toHaveBeenCalledTimes(1);

  // Changed versionId (question edited) fetches fresh data instead of reusing old cache.
  version = 'v2';
  view.rerender(<AiBox questionId="q2" attemptId="a3" versionId="v2" available={true} allowed={true} />);
  fireEvent.click(screen.getByRole('button', { name: /AI/i }));
  expect(await screen.findByText('Gợi ý bản v2')).toBeTruthy();
  expect(fetchMock).toHaveBeenCalledTimes(2);

  // Turning AI off purges all cached sessionStorage entries.
  view.rerender(<AiBox questionId="q2" attemptId="a3" versionId="v2" available={true} allowed={false} />);
  expect(sessionStorage.getItem('ic3-ai-exp:v1:q2')).toBeNull();
  expect(sessionStorage.getItem('ic3-ai-exp:v2:q2')).toBeNull();
});
