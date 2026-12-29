export const APP_NAME = 'IC3 Learning';

export interface HotRegion { x: number; y: number; w: number; h: number }
export interface Dot { x: number; y: number }

export function isValidHotRegion(value: unknown): value is HotRegion {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const r = value as Record<string, unknown>;
  return (
    typeof r.x === 'number' && Number.isFinite(r.x) &&
    typeof r.y === 'number' && Number.isFinite(r.y) &&
    typeof r.w === 'number' && Number.isFinite(r.w) &&
    typeof r.h === 'number' && Number.isFinite(r.h) &&
    r.x >= 0 && r.y >= 0 && r.w > 0 && r.h > 0 &&
    r.x + r.w <= 100 && r.y + r.h <= 100
  );
}

export function isValidDot(value: unknown): value is Dot {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const d = value as Record<string, unknown>;
  return (
    typeof d.x === 'number' && Number.isFinite(d.x) && d.x >= 0 && d.x <= 100 &&
    typeof d.y === 'number' && Number.isFinite(d.y) && d.y >= 0 && d.y <= 100
  );
}

export interface AnswerQuestion {
  id: string; qtype: 'mc' | 'cb' | 'grid' | 'hot' | 'match'; required?: boolean;
  options: readonly { text: string }[]; rows: readonly { text: string }[] | null;
}
export type AnswerState = 'blank' | 'partial' | 'complete' | 'invalid';

// This validator uses only the public question shape; it never needs grading keys.
export function inspectStudentAnswer(question: AnswerQuestion, answer: unknown): AnswerState {
  if (answer === undefined || answer === null) return 'blank';
  if (!Array.isArray(answer)) return 'invalid';
  if (answer.length === 0) return 'blank';
  if (question.qtype === 'hot') {
    if (answer.length > 50) return 'invalid';
    return answer.every(isValidDot) ? 'complete' : 'invalid';
  }
  const values = Array.from(answer) as unknown[];
  if (!values.every(value => typeof value === 'number' && Number.isInteger(value))) return 'invalid';
  const indices = values as number[];
  if (question.qtype === 'grid' || question.qtype === 'match') {
    if (!question.rows?.length || indices.length !== question.rows.length || indices.some(value => value < -1 || value >= question.options.length)) return 'invalid';
    if (question.qtype === 'match') {
      const used = indices.filter(value => value >= 0);
      if (new Set(used).size !== used.length) return 'invalid';
    }
    return indices.every(value => value === -1) ? 'blank' : indices.some(value => value === -1) ? 'partial' : 'complete';
  }
  if (question.qtype !== 'mc' && question.qtype !== 'cb') return 'invalid';
  if (indices.some(value => value < 0 || value >= question.options.length) || new Set(indices).size !== indices.length) return 'invalid';
  if (question.qtype === 'mc' && indices.length !== 1) return 'invalid';
  return 'complete';
}

export function validateStudentAnswers(questions: readonly AnswerQuestion[], answers: Record<string, unknown>): { complete: boolean; missingQuestionIds: string[]; invalidQuestionIds: string[] } {
  const missingQuestionIds: string[] = [], invalidQuestionIds: string[] = [];
  for (const question of questions) {
    const value = Object.hasOwn(answers, question.id) ? answers[question.id] : undefined;
    const state = inspectStudentAnswer(question, value);
    if (state === 'invalid') invalidQuestionIds.push(question.id);
    else if (question.required !== false && state !== 'complete') missingQuestionIds.push(question.id);
  }
  return { complete: missingQuestionIds.length === 0 && invalidQuestionIds.length === 0, missingQuestionIds, invalidQuestionIds };
}

export { formatAiText } from './aiText.ts';
export type {
  GridAnswerRow, QuestionInput, QuestionOption, QuestionType, TeacherContentTopic,
  TeacherQuestion, TopicCopyInput, TopicCreateInput, TopicKind, TopicQuestionsResponse,
  TopicUsage, TopicWriteResponse, QuestionWriteResponse, VersionedWrite
} from './teacherContent';
export type { ExamAction, ExamSettings, ExamState, ExamViolationKind, ExamViolationRequest, ExamRedoRequest, ExamTeacherResetRequest } from './exam';
