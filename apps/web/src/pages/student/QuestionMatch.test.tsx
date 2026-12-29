// @vitest-environment jsdom
import React, { useState } from 'react';
import { afterEach, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import QuestionMatch from './components/QuestionMatch';
import SubmittedReviewPage from './SubmittedReviewPage';
import type { StudentReview } from '../../../../../packages/shared/src/quiz';

afterEach(cleanup);

function Harness() {
  const [selected, setSelected] = useState<number[]>([-1, -1, -1]);
  return (
    <QuestionMatch
      rows={[
        { i: 0, text: 'Xem video hài' },
        { i: 1, text: 'Gửi email cho GV' },
        { i: 2, text: 'Dùng Google Scholar' },
      ]}
      choices={[
        { i: 2, text: 'Thông tin', image: null },
        { i: 0, text: 'Giải trí', image: null },
        { i: 1, text: 'Giao tiếp', image: null },
      ]}
      selected={selected}
      onChange={setSelected}
    />
  );
}

it('pairs pieces by clicking right then left and allows unpairing', () => {
  render(<Harness />);
  expect(screen.getByText('Mảnh ghép (3)')).toBeTruthy();

  fireEvent.click(screen.getByRole('button', { name: 'Giải trí' }));
  fireEvent.click(screen.getByRole('button', { name: 'Ghép vào Xem video hài' }));
  expect(screen.getByText('Mảnh ghép (2)')).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Bỏ ghép Xem video hài' })).toBeTruthy();

  fireEvent.click(screen.getByRole('button', { name: 'Bỏ ghép Xem video hài' }));
  expect(screen.getByText('Mảnh ghép (3)')).toBeTruthy();
});

it('renders match question review showing correct and wrong pairs', () => {
  const review: StudentReview = {
    attemptId: 'att-1',
    day: '2026-12-29',
    seed: 1,
    topic: { id: 't1', chude: 'IC3', test: 'Test 1' },
    questions: [
      {
        id: 'q1',
        qtype: 'match',
        body: 'Ghép nối hoạt động với mục đích',
        required: true,
        image: null,
        options: [
          { i: 0, text: 'Giải trí', image: null },
          { i: 1, text: 'Giao tiếp', image: null },
        ],
        rows: [
          { i: 0, text: 'Xem video hài' },
          { i: 1, text: 'Gửi email' },
        ],
      },
    ],
    answers: { q1: [0, -1] },
    grading: [
      {
        questionId: 'q1',
        correct: [],
        earned1000: 500,
        max1000: 1000,
        rows: [
          { i: 0, correct: 0, earned1000: 500, max1000: 500 },
          { i: 1, correct: 1, earned1000: 0, max1000: 500 },
        ],
      },
    ],
    result: {
      attemptId: 'att-1',
      score: 500,
      max: 1000,
      passed: false,
      threshold: 900,
      submittedAt: '2026-12-29T07:00:00Z',
    },
  };

  render(<SubmittedReviewPage data={review} onClose={() => {}} onRetry={() => {}} />);
  expect(screen.getByText('Xem video hài')).toBeTruthy();
  expect(screen.getByText('(chưa ghép)')).toBeTruthy();
  expect(screen.getByText('Giao tiếp')).toBeTruthy();
  expect(screen.getByLabelText('Đúng')).toBeTruthy();
  expect(screen.getByLabelText('Sai')).toBeTruthy();
});
