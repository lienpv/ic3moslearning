// @vitest-environment jsdom
import React from 'react';
import { it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor, within } from '@testing-library/react';
import AiBox from './components/AiBox';
import { clearAiExplanationCache } from '../../lib/aiCache';

afterEach(() => { cleanup(); clearAiExplanationCache(); vi.unstubAllGlobals(); });

it('shows AI button when allowed, opens right-side drawer, notifies without fetch when unavailable, and loads details inline', async () => {
  const fetchMock = vi.fn(async () => Response.json({
    summary: 'Hãy nghĩ đến **thiết bị nhập**',
    detail: '- Chuột dùng để điều khiển con trỏ\n- Màn hình dùng để hiển thị',
    answer: 'Chuột'
  }));
  vi.stubGlobal('fetch', fetchMock);
  const view = render(<AiBox questionId="q1" attemptId="a1" versionId="v1" available={false} allowed={false} />);
  expect(view.container.textContent).toBe('');

  view.rerender(<AiBox questionId="q1" attemptId="a1" versionId="v1" available={false} allowed={true} />);
  fireEvent.click(screen.getByRole('button', { name: 'Trợ giúp AI' }));
  const drawer = await screen.findByRole('complementary', { name: 'Trợ giúp AI' });
  expect(within(drawer).getByText(/chưa được tạo lời giải AI/i)).toBeTruthy();
  expect(fetchMock).not.toHaveBeenCalled();

  view.rerender(<AiBox questionId="q1" attemptId="a1" versionId="v1" available={true} allowed={true} />);
  expect(screen.queryByRole('complementary', { name: 'Trợ giúp AI' })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Trợ giúp AI' }));
  const openDrawer = await screen.findByRole('complementary', { name: 'Trợ giúp AI' });
  await within(openDrawer).findByText(/thiết bị nhập/);
  expect(fetchMock).toHaveBeenCalledTimes(1);

  fireEvent.click(within(openDrawer).getByRole('button', { name: 'Xem chi tiết' }));
  const detail = await within(openDrawer).findByText(/điều khiển con trỏ/);
  const answer = within(openDrawer).getByRole('heading', { name: 'Đáp án' });
  expect(detail.compareDocumentPosition(answer) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

  fireEvent.click(within(openDrawer).getByRole('button', { name: 'Đóng trợ giúp AI' }));
  expect(screen.queryByRole('complementary', { name: 'Trợ giúp AI' })).toBeNull();

  // Clicking the backdrop closes the drawer (used on small screens <= 900px).
  fireEvent.click(screen.getByRole('button', { name: 'Trợ giúp AI' }));
  await screen.findByRole('complementary', { name: 'Trợ giúp AI' });
  const backdrop = document.querySelector('.study-ai-backdrop');
  expect(backdrop).toBeTruthy();
  fireEvent.click(backdrop!);
  expect(screen.queryByRole('complementary', { name: 'Trợ giúp AI' })).toBeNull();

  // Re-opening & turning AI off (e.g. exam mode) removes button and drawer immediately.
  fireEvent.click(screen.getByRole('button', { name: 'Trợ giúp AI' }));
  await screen.findByRole('complementary', { name: 'Trợ giúp AI' });
  view.rerender(<AiBox questionId="q1" attemptId="a1" versionId="v1" available={true} allowed={false} />);
  await waitFor(() => expect(screen.queryByRole('complementary', { name: 'Trợ giúp AI' })).toBeNull());
  expect(screen.queryByRole('button', { name: 'Trợ giúp AI' })).toBeNull();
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
  fireEvent.click(screen.getByRole('button', { name: 'Trợ giúp AI' }));
  expect(await screen.findByText('Gợi ý bản v1')).toBeTruthy();
  expect(fetchMock).toHaveBeenCalledTimes(1);
  expect(sessionStorage.getItem('ic3-ai-exp:v1:q2')).toBeTruthy();

  // New attempt with same versionId starts collapsed, then serves from sessionStorage with 0 extra fetch.
  view.rerender(<AiBox questionId="q2" attemptId="a2" versionId="v1" available={true} allowed={true} />);
  expect(screen.queryByText('Gợi ý bản v1')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Trợ giúp AI' }));
  expect(await screen.findByText('Gợi ý bản v1')).toBeTruthy();
  expect(fetchMock).toHaveBeenCalledTimes(1);

  // Changed versionId (question edited) fetches fresh data instead of reusing old cache.
  version = 'v2';
  view.rerender(<AiBox questionId="q2" attemptId="a3" versionId="v2" available={true} allowed={true} />);
  fireEvent.click(screen.getByRole('button', { name: 'Trợ giúp AI' }));
  expect(await screen.findByText('Gợi ý bản v2')).toBeTruthy();
  expect(fetchMock).toHaveBeenCalledTimes(2);

  // Turning AI off purges all cached sessionStorage entries.
  view.rerender(<AiBox questionId="q2" attemptId="a3" versionId="v2" available={true} allowed={false} />);
  expect(sessionStorage.getItem('ic3-ai-exp:v1:q2')).toBeNull();
  expect(sessionStorage.getItem('ic3-ai-exp:v2:q2')).toBeNull();
});
