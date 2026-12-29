import type { QuestionInput } from '../../../../packages/shared/src/teacherContent.ts';
import { isValidHotRegion } from '../../../../packages/shared/src/index.ts';
import { isStableMediaPath } from '../forms/media.ts';

const validText = (value: unknown, max: number) => typeof value === 'string' && value.trim().length > 0 && value.length <= max;
const validPoints = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value) && value > 0 && value <= 1000000;
const validImage = (value: unknown) => value === undefined || value === null || isStableMediaPath(value);

export function validateQuestion(value: QuestionInput): string | null {
  if (!value || typeof value !== 'object') return 'Câu hỏi chưa hợp lệ.';
  if (!['mc', 'cb', 'grid', 'hot', 'match'].includes(value.qtype)) return 'Loại câu hỏi chưa được hỗ trợ.';
  if (!validText(value.body, 4000)) return 'Nội dung câu hỏi không được để trống.';
  if (value.required !== undefined && typeof value.required !== 'boolean') return 'Trạng thái bắt buộc chưa hợp lệ.';
  if (!validImage(value.image)) return 'Ảnh câu hỏi cần dùng đường dẫn ảnh đã tải lên.';

  if (value.qtype === 'hot') {
    if (!value.image || !isStableMediaPath(value.image)) return 'Câu bấm vào hình cần tải lên một ảnh hợp lệ.';
    if (value.rows !== undefined && value.rows !== null) return 'Câu bấm vào hình không dùng dòng bảng.';
    if (value.options !== undefined && (!Array.isArray(value.options) || value.options.length > 0)) return 'Câu bấm vào hình không dùng danh sách lựa chọn.';
    if (!isValidHotRegion(value.answer)) return 'Hãy kéo chuột trên ảnh để khoanh một vùng đáp án đúng hợp lệ.';
    if (!validPoints(value.points)) return 'Điểm câu hỏi phải lớn hơn 0.';
    return null;
  }

  if (!Array.isArray(value.options) || value.options.length < 2 || value.options.length > 8) return 'Câu hỏi cần từ 2 đến 8 lựa chọn.';
  if (!value.options.every(option => option && typeof option === 'object' && validText(option.text, 1000) && validImage(option.image))) return 'Nội dung hoặc ảnh lựa chọn chưa hợp lệ.';
  if (value.qtype === 'match') {
    if (new Set(value.options.map(option => option.text)).size !== value.options.length) return 'Nội dung các mảnh ghép bên phải không được trùng nhau.';
    if (!Array.isArray(value.rows) || value.rows.length < 2 || value.rows.length > 8 || value.rows.length > value.options.length) return 'Câu ghép nối cần từ 2 đến 8 cặp ghép hợp lệ.';
    if (value.answer !== undefined && (!Array.isArray(value.answer) || value.answer.length > 0)) return 'Câu ghép nối dùng đáp án theo từng cặp.';
    const seenLeft = new Set<string>(), seenRight = new Set<string>();
    for (let index = 0; index < value.rows.length; index++) {
      const row = value.rows[index];
      if (!row || !validText(row.text, 1000) || typeof row.correct !== 'string' || !row.correct.trim() ||
        value.options.filter(option => option.text === row.correct).length !== 1 || !validPoints(row.points))
        return `Cặp ${index + 1} cần đủ vế trái, vế phải và điểm hợp lệ.`;
      if (seenLeft.has(row.text) || seenRight.has(row.correct)) return 'Vế trái và vế phải của các cặp ghép không được trùng nhau.';
      seenLeft.add(row.text); seenRight.add(row.correct);
    }
    if (value.points !== undefined && (!Number.isFinite(value.points) || value.points !== value.rows.reduce((sum, row) => sum + row.points, 0))) return 'Tổng điểm phải bằng tổng điểm các cặp.';
    return null;
  }
  if (value.qtype === 'grid') {
    if (!Array.isArray(value.rows) || value.rows.length < 1 || value.rows.length > 100) return 'Bảng cần có ít nhất một dòng.';
    if (value.answer !== undefined && (!Array.isArray(value.answer) || value.answer.length > 0)) return 'Câu bảng dùng đáp án theo từng dòng.';
    for (let index = 0; index < value.rows.length; index++) {
      const row = value.rows[index];
      if (!row || !validText(row.text, 1000) || typeof row.correct !== 'string' || !row.correct.trim() ||
        value.options.filter(option => option.text === row.correct).length !== 1 || !validPoints(row.points))
        return `Dòng ${index + 1} cần nội dung, đáp án đúng và điểm hợp lệ.`;
    }
    if (value.points !== undefined && (!Number.isFinite(value.points) || value.points !== value.rows.reduce((sum, row) => sum + row.points, 0))) return 'Tổng điểm phải bằng tổng điểm các dòng.';
    return null;
  }
  if (value.rows !== undefined && value.rows !== null) return 'Câu trắc nghiệm không dùng dòng bảng.';
  if (!validPoints(value.points)) return 'Điểm câu hỏi phải lớn hơn 0.';
  if (!Array.isArray(value.answer) || value.answer.length < 1 ||
    (value.qtype === 'mc' && value.answer.length !== 1)) return value.qtype === 'mc' ? 'Câu một đáp án cần đúng một đáp án đúng.' : 'Câu nhiều đáp án cần ít nhất một đáp án đúng.';
  if (!value.answer.every(index => Number.isInteger(index) && index >= 0 && index < value.options.length) ||
    new Set(value.answer).size !== value.answer.length) return 'Danh sách đáp án đúng bị trùng hoặc không thuộc lựa chọn.';
  return null;
}
