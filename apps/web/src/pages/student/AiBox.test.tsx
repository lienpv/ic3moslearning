// @vitest-environment jsdom
import React from 'react';
import { beforeAll, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react';
import AiBox from './components/AiBox';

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

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it('shows AI button only when available & allowed, loads summary and opens detail modal with answer after detail', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => Response.json({
    summary: 'Hãy nghĩ đến **thiết bị nhập**',
    detail: '- Chuột dùng để điều khiển con trỏ\n- Màn hình dùng để hiển thị',
    answer: 'Chuột'
  })));
  const view = render(<AiBox questionId="q1" attemptId="a1" available={false} allowed={true} />);
  expect(view.container.textContent).toBe('');

  view.rerender(<AiBox questionId="q1" attemptId="a1" available={true} allowed={true} />);
  fireEvent.click(screen.getByRole('button', { name: /AI/i }));
  await screen.findByText(/thiết bị nhập/);

  fireEvent.click(screen.getByRole('button', { name: 'Xem chi tiết' }));
  const detail = await screen.findByText(/điều khiển con trỏ/);
  const answer = screen.getByRole('heading', { name: 'Đáp án' });
  expect(detail.compareDocumentPosition(answer) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

  // Turning AI off (e.g. exam mode enabled) removes button, card, and dialog immediately.
  view.rerender(<AiBox questionId="q1" attemptId="a1" available={true} allowed={false} />);
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  expect(screen.queryByText(/thiết bị nhập/)).toBeNull();
});
