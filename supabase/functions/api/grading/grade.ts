import { inspectStudentAnswer, isValidDot, isValidHotRegion, type Dot, type HotRegion } from '@ic3/shared';

export interface QuestionRow {
  id: string; qtype: 'mc' | 'cb' | 'grid' | 'hot' | 'match'; required: boolean;
  options: { text: string }[];
  rows: { text: string; correct: string | null; points: number }[] | null;
  answer: number[] | HotRegion; points: number;
}
export type StudentAnswer = number[] | Dot[];
export interface QuestionResult { questionId: string; earned: number; max: number }
const validPoints = (value: number) => Number.isFinite(value) && value >= 0;

export function gradeHot(region: HotRegion, answer: unknown, points: number): { earned: number; max: number } {
  const max = validPoints(points) ? points : 0;
  if (!isValidHotRegion(region) || max <= 0) return { earned: 0, max };
  if (!Array.isArray(answer) || answer.length < 1 || answer.length > 50) return { earned: 0, max };
  if (!answer.every(isValidDot)) return { earned: 0, max };
  const allInside = answer.every(dot =>
    dot.x >= region.x && dot.x <= region.x + region.w &&
    dot.y >= region.y && dot.y <= region.y + region.h
  );
  return { earned: allInside ? max : 0, max };
}

export function gradeQuestion(question: QuestionRow, answer: unknown): QuestionResult {
  if (question.qtype === 'hot') {
    const scored = gradeHot(question.answer as HotRegion, answer, question.points);
    return { questionId: question.id, earned: Math.min(scored.max, scored.earned), max: scored.max };
  }
  const isRowBased = question.qtype === 'grid' || question.qtype === 'match';
  const scoredRows = isRowBased ? (question.rows || []).filter(row => row.correct !== null && validPoints(row.points)) : [];
  const max = isRowBased ? scoredRows.reduce((sum, row) => sum + row.points, 0) : validPoints(question.points) ? question.points : 0;
  const result: QuestionResult = { questionId: question.id, earned: 0, max: Number.isFinite(max) ? max : 0 };
  const state = inspectStudentAnswer(question, answer);
  if (state === 'blank' || state === 'invalid') return result;
  const selected = answer as number[];
  const correctKey = question.answer as number[];
  if (isRowBased) {
    result.earned = (question.rows || []).reduce((sum, row, index) => sum + (row.correct !== null && validPoints(row.points) && selected[index] >= 0 && question.options[selected[index]]?.text === row.correct ? row.points : 0), 0);
  } else if (selected.length === correctKey.length && selected.every(index => correctKey.includes(index))) {
    result.earned = result.max;
  }
  result.earned = Math.min(result.max, result.earned);
  return result;
}

export function gradeAttempt(questions: QuestionRow[], answers: Record<string, unknown>): { score: number; perQuestion: { questionId: string; earned1000: number; max1000: number }[] } {
  const results = questions.map(question => gradeQuestion(question, Object.hasOwn(answers, question.id) ? answers[question.id] : undefined));
  // Scale before summing so even large finite weights cannot overflow the total.
  const scale = results.reduce((largest, result) => Math.max(largest, result.max), 0);
  const max = scale > 0 ? results.reduce((sum, result) => sum + result.max / scale, 0) : 0;
  const earned = scale > 0 ? results.reduce((sum, result) => sum + result.earned / scale, 0) : 0;
  const normalized = (points: number) => max > 0 ? points / scale / max * 1000 : 0;
  return {
    score: max > 0 ? Math.min(1000, Math.max(0, Math.round(earned / max * 1000))) : 0,
    perQuestion: results.map(result => ({ questionId: result.questionId, earned1000: Math.round(normalized(result.earned) * 10) / 10, max1000: Math.round(normalized(result.max) * 10) / 10 })),
  };
}

export function assertQuizReady(questions: QuestionRow[]): void {
  const fail = () => { throw Error('QUIZ_NOT_READY'); };
  if (!Array.isArray(questions) || !questions.length) fail();
  const ids = new Set<string>(); let hasPoints = false;
  for (const question of questions) {
    if (!question || typeof question.id !== 'string' || !question.id.trim() || ids.has(question.id) || !['mc', 'cb', 'grid', 'hot', 'match'].includes(question.qtype) || !validPoints(question.points)) fail();
    ids.add(question.id);
    if (question.qtype === 'hot') {
      if (!isValidHotRegion(question.answer) || !Array.isArray(question.options) || question.options.length !== 0) fail();
      if (question.points > 0) hasPoints = true;
      continue;
    }
    if (!Array.isArray(question.options) || !question.options.length || !question.options.every(option => option && typeof option.text === 'string' && option.text.trim().length > 0)) fail();
    if (question.qtype === 'match') {
      if (question.options.length < 2 || question.options.length > 8) fail();
      if (!Array.isArray(question.rows) || question.rows.length < 2 || question.rows.length > 8 || question.rows.length > question.options.length) fail();
      const usedCorrect = new Set<string>();
      for (const row of question.rows!) {
        if (!row || typeof row.text !== 'string' || !row.text.trim() || typeof row.correct !== 'string' || !row.correct.trim() || usedCorrect.has(row.correct) || !validPoints(row.points) || question.options.filter(option => option.text === row.correct).length !== 1) { fail(); continue; }
        usedCorrect.add(row.correct);
        if (row.points > 0) hasPoints = true;
      }
      if (!Number.isFinite(question.rows!.reduce((sum, row) => sum + row.points, 0))) fail();
    } else if (question.qtype === 'grid') {
      if (!Array.isArray(question.rows) || !question.rows.length) fail();
      for (const row of question.rows!) {
        if (!row || typeof row.text !== 'string' || !row.text.trim() || typeof row.correct !== 'string' || !row.correct.trim() || !validPoints(row.points) || question.options.filter(option => option.text === row.correct).length !== 1) fail();
        if (row.points > 0) hasPoints = true;
      }
      if (!Number.isFinite(question.rows!.reduce((sum, row) => sum + row.points, 0))) fail();
    } else {
      if (inspectStudentAnswer(question, question.answer) !== 'complete') fail();
      if (question.points > 0) hasPoints = true;
    }
  }
  if (!hasPoints) fail();
}
