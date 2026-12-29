import type { TeacherTopic } from '../../../../packages/shared/src/teacherCatalog';
import { isValidHotRegion, type HotRegion } from '../../../../packages/shared/src/index';
import { apiFetch, ApiError } from './api';

export interface QuestionDraft {
  qtype: 'mc' | 'cb' | 'grid' | 'hot' | 'match';
  required: boolean;
  body: string;
  image: string | null;
  options: { text: string; image: string | null }[];
  rows: { text: string; correct: string; points: number }[] | null;
  answer: number[] | HotRegion;
  points: number;
}
export interface TeacherQuestion extends QuestionDraft { id: string; position: number; editingIssue?: undefined }
export interface BlockedTeacherQuestion { id: string; position: number; body: string; qtype: 'unsupported'; originalType: string; required: boolean; points: number; editingIssue: string }
export type TeacherQuestionRow = TeacherQuestion | BlockedTeacherQuestion;
export interface QuestionContext { questions: TeacherQuestionRow[]; version: number }
export interface TopicContext { topic: TeacherTopic; version: number }

const record = (value: unknown): value is Record<string, any> => !!value && typeof value === 'object' && !Array.isArray(value);
const image = (value: unknown) => value === undefined || value === null || typeof value === 'string';

export function editableQuestionIssue(value: unknown): string | null {
  if (!record(value)) return 'Dữ liệu câu hỏi chưa hợp lệ, chưa thể soạn.';
  if (!['mc', 'cb', 'grid', 'hot', 'match'].includes(value.qtype)) return 'Dạng câu hỏi này chưa được hỗ trợ soạn.';
  if (typeof value.body !== 'string' || value.required !== undefined && typeof value.required !== 'boolean' || typeof value.points !== 'number' || !Number.isFinite(value.points) || value.points < 0 || !image(value.image)) {
    return 'Thông tin câu hỏi chưa hợp lệ, chưa thể soạn.';
  }
  if (value.qtype === 'hot') {
    if (!Array.isArray(value.options) || value.options.length > 0) return 'Câu bấm hình có lựa chọn cũ chưa tương thích.';
    if (value.answer !== undefined && value.answer !== null && !(Array.isArray(value.answer) && value.answer.length === 0) && !isValidHotRegion(value.answer)) {
      return 'Vùng bấm hình chưa hợp lệ, chưa thể soạn.';
    }
    return null;
  }
  if (!Array.isArray(value.options) || value.options.some((option: unknown) => !record(option) || typeof option.text !== 'string' || !image(option.image))) {
    return 'Dữ liệu lựa chọn chưa hợp lệ, chưa thể soạn.';
  }
  const answer = value.answer ?? [];
  if (!Array.isArray(answer) || answer.some((index: unknown) => !Number.isInteger(index) || (index as number) < 0 || (index as number) >= value.options.length) || new Set(answer).size !== answer.length) {
    return 'Chỉ số đáp án chưa hợp lệ, chưa thể soạn.';
  }
  if ((value.qtype === 'grid' || value.qtype === 'match') && value.rows != null && (!Array.isArray(value.rows) || value.rows.some((row: unknown) => !record(row) || typeof row.text !== 'string' || row.correct != null && typeof row.correct !== 'string' || typeof row.points !== 'number' || !Number.isFinite(row.points) || row.points < 0))) {
    return 'Dữ liệu dòng chưa hợp lệ, chưa thể soạn.';
  }
  return null;
}

export const contentPath = (id: string) => '/api/teacher/topics/' + encodeURIComponent(id);

export async function loadQuestionContext(id: string): Promise<QuestionContext> {
  const value = await apiFetch<unknown>(contentPath(id) + '/questions');
  if (!record(value) || !Array.isArray(value.questions) || !Number.isSafeInteger(value.version) || value.version < 1) {
    throw Error('Chưa tải được phiên bản bộ đề. Hãy tải lại.');
  }
  const seen = new Set<string>();
  const questions: TeacherQuestionRow[] = value.questions.map((raw: unknown, index: number) => {
    if (!record(raw) || typeof raw.id !== 'string' || !raw.id || seen.has(raw.id)) {
      throw Error('Bộ đề có mã câu hỏi chưa hợp lệ. Hãy tải lại.');
    }
    seen.add(raw.id);
    const issue = editableQuestionIssue(raw);
    const common = {
      id: raw.id,
      position: Number.isInteger(raw.position) ? raw.position : index,
      body: typeof raw.body === 'string' ? raw.body : 'Câu hỏi chưa có nội dung.',
      required: raw.required !== false,
      points: typeof raw.points === 'number' && Number.isFinite(raw.points) ? raw.points : 0
    };
    if (issue) return { ...common, qtype: 'unsupported', originalType: typeof raw.qtype === 'string' ? raw.qtype : '', editingIssue: issue };
    if (raw.qtype === 'hot') {
      return {
        ...common,
        qtype: 'hot',
        image: raw.image ?? null,
        options: [],
        rows: null,
        answer: isValidHotRegion(raw.answer) ? raw.answer : []
      };
    }
    return {
      ...common,
      qtype: raw.qtype,
      image: raw.image ?? null,
      options: raw.options.map((option: any) => ({ text: option.text, image: option.image ?? null })),
      rows: (raw.qtype === 'grid' || raw.qtype === 'match') && Array.isArray(raw.rows) ? raw.rows.map((row: any) => ({ text: row.text, correct: row.correct ?? '', points: row.points })) : null,
      answer: [...(raw.answer ?? [])]
    };
  });
  return { version: value.version, questions };
}

export function questionTypeLabel(question: TeacherQuestionRow) {
  const type = question.qtype === 'unsupported' ? question.originalType : question.qtype;
  return type === 'mc' ? 'Một đáp án' : type === 'cb' ? 'Nhiều đáp án' : type === 'grid' ? 'Câu bảng' : type === 'match' ? 'Ghép nối' : type === 'hot' ? 'Câu bấm hình' : 'Dạng câu hỏi khác';
}

export async function subjectMemberVersions(grade: number, subject: string): Promise<Record<string, number>> {
  const list = await apiFetch<unknown>('/api/teacher/topics?khoi=' + grade);
  if (!Array.isArray(list)) throw new ApiError(502, 'Chưa tải được phiên bản chủ đề.');
  const members = list.filter(row => record(row) && row.kind === 'teacher' && row.grade === grade && row.subject === subject);
  if (!members.length) throw new ApiError(409, 'Chủ đề không còn bộ đề riêng trong khối đã chọn.');
  if (members.some(row => typeof row.id !== 'string' || !row.id || !Number.isSafeInteger(row.version) || row.version < 1) || new Set(members.map(row => row.id)).size !== members.length) {
    throw new ApiError(502, 'Chưa tải được phiên bản chủ đề.');
  }
  return Object.fromEntries(members.map(row => [row.id, row.version]));
}

export function writtenTopicId(value: unknown): string {
  if (record(value)) {
    const id = value.id ?? value.topicId ?? value.topic?.id;
    if (typeof id === 'string' && id) return id;
  }
  throw Error('Chưa xác nhận được bộ đề đã lưu. Hãy thử lại cùng yêu cầu.');
}
