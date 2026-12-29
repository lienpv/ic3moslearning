import { describe, expect, it } from 'vitest';
import { inspectStudentAnswer, validateStudentAnswers } from '../src/index';
import {
  assertQuizReady,
  gradeAttempt,
  gradeQuestion,
  type QuestionRow,
} from '../../../supabase/functions/api/grading/grade';

const matchQuestion: QuestionRow = {
  id: 'q-match',
  qtype: 'match',
  required: true,
  options: [{ text: 'Giải trí' }, { text: 'Giao tiếp' }, { text: 'Thông tin' }],
  rows: [
    { text: 'Xem video hài', correct: 'Giải trí', points: 1 },
    { text: 'Gửi email cho GV', correct: 'Giao tiếp', points: 1 },
    { text: 'Dùng Google Scholar', correct: 'Thông tin', points: 1 },
  ],
  answer: [],
  points: 3,
};

describe('match question validation and grading', () => {
  it('validates blank, partial, complete, and duplicate-assignment states', () => {
    expect(inspectStudentAnswer(matchQuestion, undefined)).toBe('blank');
    expect(inspectStudentAnswer(matchQuestion, [-1, -1, -1])).toBe('blank');
    expect(inspectStudentAnswer(matchQuestion, [0, -1, -1])).toBe('partial');
    expect(inspectStudentAnswer(matchQuestion, [0, 1, 2])).toBe('complete');
    expect(inspectStudentAnswer(matchQuestion, [0, 0, 2])).toBe('invalid');
    expect(inspectStudentAnswer(matchQuestion, [0, 1])).toBe('invalid');

    expect(validateStudentAnswers([matchQuestion], { 'q-match': [0, 1, 2] }).complete).toBe(true);
    expect(validateStudentAnswers([matchQuestion], { 'q-match': [0, 0, 2] }).invalidQuestionIds).toEqual(['q-match']);
  });

  it('grades full and partial matches proportionally', () => {
    expect(gradeQuestion(matchQuestion, [0, 1, 2])).toEqual({
      questionId: 'q-match',
      earned: 3,
      max: 3,
    });
    expect(gradeQuestion(matchQuestion, [0, 2, 1])).toEqual({
      questionId: 'q-match',
      earned: 1,
      max: 3,
    });
    expect(gradeAttempt([matchQuestion], { 'q-match': [0, 2, 1] }).score).toBe(333);
    expect(gradeAttempt([matchQuestion], { 'q-match': [0, 1, 2] }).score).toBe(1000);
  });

  it('checks quiz readiness for match questions', () => {
    expect(() => assertQuizReady([matchQuestion])).not.toThrow();
    expect(() =>
      assertQuizReady([
        {
          ...matchQuestion,
          rows: [
            { text: 'A', correct: 'Giải trí', points: 1 },
            { text: 'B', correct: 'Giải trí', points: 1 },
          ],
        },
      ]),
    ).toThrow('QUIZ_NOT_READY');
  });
});
