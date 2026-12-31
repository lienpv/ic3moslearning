// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeAll, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import BankQuestionPickerDialog from './BankQuestionPickerDialog';

const targetTopic: any = {
  id: 'target-1',
  grade: 4,
  subject: 'Ôn tập',
  title: 'Đề ôn tập 1',
  kind: 'teacher',
  questions: 1,
  formId: null,
  ready: false,
  canEdit: true,
  version: 3,
};

const existingQuestions: any[] = [
  {
    id: 'ex-1',
    position: 0,
    qtype: 'mc',
    body: 'Câu MC trùng',
    options: [{ text: 'A', image: null }, { text: 'B', image: null }],
    rows: null,
    answer: [0],
    points: 1,
    image: null,
    required: true,
  },
];

const catalog = {
  programs: [{ id: 'p4', title: 'IC3 Spark L2', grade: 4, ownerId: null, scope: 'system', scopeSchoolId: null, effectiveScope: 'system', effectiveSchoolId: null, version: 1, canEdit: false, canShare: false }],
  subjects: [
    { id: 's1', programId: 'p4', title: 'Chủ đề 1', grade: 4, ownerId: null, scope: 'system', scopeSchoolId: null, effectiveScope: 'system', effectiveSchoolId: null, version: 1, canEdit: false, canShare: false },
    { id: 's2', programId: 'p4', title: 'Chủ đề 2', grade: 4, ownerId: null, scope: 'system', scopeSchoolId: null, effectiveScope: 'system', effectiveSchoolId: null, version: 1, canEdit: false, canShare: false },
  ],
  tests: [
    { id: 'target-1', externalId: null, grade: 4, subject: 'Ôn tập', title: 'Đề ôn tập 1', kind: 'teacher', formId: null, ready: false, questions: 1, programId: 'p4', subjectId: 's1', programTitle: 'IC3 Spark L2', ownerId: 'u1', scope: 'private', scopeSchoolId: null, effectiveScope: 'private', effectiveSchoolId: null, version: 3, canEdit: true, canShare: false },
    { id: 't-g5', externalId: null, grade: 5, subject: 'Khối 5', title: 'Đề khối 5', kind: 'shared', formId: null, ready: true, questions: 2, programId: 'p5', subjectId: 's5', programTitle: 'IC3 Spark L3', ownerId: null, scope: 'system', scopeSchoolId: null, effectiveScope: 'system', effectiveSchoolId: null, version: 1, canEdit: false, canShare: false },
    { id: 't1', externalId: null, grade: 4, subject: 'Chủ đề 1', title: 'Đề 1', kind: 'shared', formId: null, ready: true, questions: 3, programId: 'p4', subjectId: 's1', programTitle: 'IC3 Spark L2', ownerId: null, scope: 'system', scopeSchoolId: null, effectiveScope: 'system', effectiveSchoolId: null, version: 1, canEdit: false, canShare: false },
    { id: 't2', externalId: null, grade: 4, subject: 'Chủ đề 2', title: 'Đề 2', kind: 'shared', formId: null, ready: true, questions: 1, programId: 'p4', subjectId: 's2', programTitle: 'IC3 Spark L2', ownerId: null, scope: 'system', scopeSchoolId: null, effectiveScope: 'system', effectiveSchoolId: null, version: 1, canEdit: false, canShare: false },
  ],
};

const sourceQuestions = [
  { id: '11111111-1111-1111-1111-111111111111', topicId: 't1', subjectId: 's1', subject: 'Chủ đề 1', topicTitle: 'Đề 1', programId: 'p4', programTitle: 'IC3 Spark L2', effectiveScope: 'system', position: 0, qtype: 'mc', body: 'Câu MC trùng', options: [{ text: 'A', image: null }, { text: 'B', image: null }], rows: null, answer: [0], points: 1, image: null, required: true },
  { id: '22222222-2222-2222-2222-222222222222', topicId: 't1', subjectId: 's1', subject: 'Chủ đề 1', topicTitle: 'Đề 1', programId: 'p4', programTitle: 'IC3 Spark L2', effectiveScope: 'system', position: 1, qtype: 'cb', body: 'Câu CB 1', options: [{ text: '1', image: null }, { text: '2', image: null }], rows: null, answer: [0, 1], points: 2, image: null, required: true },
  { id: '33333333-3333-3333-3333-333333333333', topicId: 't1', subjectId: 's1', subject: 'Chủ đề 1', topicTitle: 'Đề 1', programId: 'p4', programTitle: 'IC3 Spark L2', effectiveScope: 'system', position: 2, qtype: 'mc', body: 'Câu MC mới', options: [{ text: 'C', image: null }, { text: 'D', image: null }], rows: null, answer: [1], points: 1, image: null, required: true },
  { id: '44444444-4444-4444-4444-444444444444', topicId: 't2', subjectId: 's2', subject: 'Chủ đề 2', topicTitle: 'Đề 2', programId: 'p4', programTitle: 'IC3 Spark L2', effectiveScope: 'system', position: 0, qtype: 'grid', body: 'Câu Bảng 1', options: [{ text: 'Đúng', image: null }, { text: 'Sai', image: null }], rows: [{ text: 'Dòng 1', correct: 'Đúng', points: 1 }], answer: [], points: 1, image: null, required: true },
];

beforeAll(() => {
  Object.defineProperty(HTMLDialogElement.prototype, 'showModal', {
    configurable: true,
    value: function (this: HTMLDialogElement) { this.open = true; },
  });
  Object.defineProperty(HTMLDialogElement.prototype, 'close', {
    configurable: true,
    value: function (this: HTMLDialogElement) { this.open = false; },
  });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it('filters same-grade sources, detects duplicates, supports quick-select/deselect by type, random pick, and import', async () => {
  const imports: any[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => {
      if (url.endsWith('/api/teacher/question-bank')) return Response.json(catalog);
      if (url.endsWith('/source-questions')) {
        const body = JSON.parse(String(init?.body)) as { topicIds: string[] };
        return Response.json({ questions: sourceQuestions.filter(q => body.topicIds.includes(q.topicId)) });
      }
      if (url.endsWith('/questions/import-bank')) {
        const body = JSON.parse(String(init?.body));
        imports.push(body);
        return Response.json({ version: 4, added: body.questionIds.length, ids: ['n1', 'n2'] }, { status: 201 });
      }
      return Response.json({});
    })
  );

  const onImported = vi.fn();
  render(
    <BankQuestionPickerDialog
      topic={targetTopic}
      version={3}
      existingQuestions={existingQuestions}
      onClose={() => {}}
      onImported={onImported}
    />
  );

  await screen.findByLabelText('Chọn chủ đề Chủ đề 1');
  expect(screen.queryByLabelText('Chọn chủ đề Khối 5')).toBeNull();

  // Select both subjects
  fireEvent.click(screen.getByLabelText('Chọn chủ đề Chủ đề 1'));
  fireEvent.click(screen.getByLabelText('Chọn chủ đề Chủ đề 2'));

  await screen.findByText('Câu MC mới');
  expect(screen.getByText('Đã có trong bộ đề')).toBeTruthy();

  // Quick-select all skips the duplicate question
  fireEvent.click(screen.getByRole('button', { name: 'Chọn tất cả' }));
  expect(screen.getByRole('button', { name: 'Thêm 3 câu vào bộ đề' })).toBeTruthy();

  // Quick-deselect all Checkboxes (Nhiều đáp án) via chip clear button
  fireEvent.click(screen.getByRole('button', { name: 'Bỏ tất cả câu Nhiều đáp án' }));
  expect(screen.getByRole('button', { name: 'Thêm 2 câu vào bộ đề' })).toBeTruthy();

  // Random pick 1 from remaining eligible non-duplicate pool (adds the CB question back)
  fireEvent.change(screen.getByLabelText('Số câu chọn ngẫu nhiên'), { target: { value: '1' } });
  fireEvent.click(screen.getByRole('button', { name: 'Chọn ngẫu nhiên' }));
  expect(screen.getByRole('button', { name: 'Thêm 3 câu vào bộ đề' })).toBeTruthy();

  // Submit import
  fireEvent.click(screen.getByRole('button', { name: 'Thêm 3 câu vào bộ đề' }));
  await waitFor(() => expect(imports).toHaveLength(1));
  expect(imports[0].version).toBe(3);
  expect(imports[0].questionIds).toHaveLength(3);
  expect(imports[0].questionIds).not.toContain('11111111-1111-1111-1111-111111111111');
  expect(onImported).toHaveBeenCalledWith(3);

  // Scope check inside dialog
  expect(within(screen.getByRole('dialog')).getByText('Đã chọn ngẫu nhiên thêm 1 câu.')).toBeTruthy();
  expect(within(screen.getByRole('dialog')).getByText(/câu hỏi$/)).toBeTruthy();
});
