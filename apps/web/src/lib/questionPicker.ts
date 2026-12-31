import type { HotRegionValue, QuestionType } from '../../../../packages/shared/src/teacherContent';

export const QUESTION_TYPE_ORDER: readonly QuestionType[] = ['mc', 'cb', 'grid', 'match', 'hot'];

export const QUESTION_TYPE_META: Record<QuestionType, { label: string; hint: string }> = {
  mc: { label: 'Một đáp án', hint: 'Multiple Choice' },
  cb: { label: 'Nhiều đáp án', hint: 'Checkboxes' },
  grid: { label: 'Câu bảng', hint: 'Multiple-Choice Grid' },
  match: { label: 'Ghép nối', hint: 'Matching' },
  hot: { label: 'Câu bấm hình', hint: 'Hotspot' },
};

export interface SelectableQuestionItem {
  id: string;
  qtype: string;
  selectable: boolean;
  duplicate: boolean;
}

export interface SignatureQuestion {
  qtype: string;
  body: string;
  image?: string | null;
  options?: { text: string; image?: string | null }[];
  rows?: { text: string; correct: string; points?: number }[] | null;
  answer?: number[] | HotRegionValue;
}

export function normalizeText(value: string): string {
  return value.normalize('NFC').trim().replace(/\s+/g, ' ').toLocaleLowerCase('vi');
}

function roundCoord(value: number): number {
  return Number.isFinite(value) ? Math.round(value * 100) / 100 : 0;
}

export function questionContentSignature(question: SignatureQuestion): string {
  const options = Array.isArray(question.options)
    ? question.options.map(option => [normalizeText(option.text || ''), option.image ?? null])
    : [];
  const rows = Array.isArray(question.rows)
    ? question.rows.map(row => [normalizeText(row.text || ''), normalizeText(row.correct || '')])
    : null;
  const answer = Array.isArray(question.answer)
    ? [...question.answer].sort((a, b) => a - b)
    : question.answer && typeof question.answer === 'object'
      ? {
          x: roundCoord(question.answer.x),
          y: roundCoord(question.answer.y),
          w: roundCoord(question.answer.w),
          h: roundCoord(question.answer.h),
        }
      : null;
  return JSON.stringify([
    question.qtype,
    normalizeText(question.body || ''),
    question.image ?? null,
    options,
    rows,
    answer,
  ]);
}

export function selectAllEligible(
  current: Set<string>,
  items: Pick<SelectableQuestionItem, 'id' | 'selectable' | 'duplicate'>[]
): Set<string> {
  const next = new Set(current);
  for (const item of items) {
    if (item.selectable && !item.duplicate) next.add(item.id);
  }
  return next;
}

export function toggleTypeSelection(
  current: Set<string>,
  items: SelectableQuestionItem[],
  qtype: string
): Set<string> {
  const next = new Set(current);
  const matching = items.filter(item => item.qtype === qtype);
  const eligible = matching.filter(item => item.selectable && !item.duplicate);
  const allEligibleSelected = eligible.length > 0 && eligible.every(item => next.has(item.id));
  const anySelected = matching.some(item => next.has(item.id));

  if (allEligibleSelected || (eligible.length === 0 && anySelected)) {
    for (const item of matching) next.delete(item.id);
  } else {
    for (const item of eligible) next.add(item.id);
  }
  return next;
}

export function deselectType(
  current: Set<string>,
  items: { id: string; qtype: string }[],
  qtype: string
): Set<string> {
  const next = new Set(current);
  for (const item of items) {
    if (item.qtype === qtype) next.delete(item.id);
  }
  return next;
}

export function pickRandomQuestionIds(
  eligibleIds: string[],
  count: number,
  alreadySelected: Set<string>,
  rng: () => number = Math.random
): string[] {
  const safeCount = Math.floor(count);
  if (!Number.isFinite(safeCount) || safeCount <= 0) return [];
  const pool = [...new Set(eligibleIds.filter(id => !alreadySelected.has(id)))];
  if (pool.length === 0) return [];
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return pool.slice(0, Math.min(safeCount, pool.length));
}

export function summarizeByType(
  items: { qtype: string }[]
): { qtype: QuestionType; label: string; count: number }[] {
  const counts = new Map<QuestionType, number>();
  for (const item of items) {
    if (item.qtype in QUESTION_TYPE_META) {
      const key = item.qtype as QuestionType;
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
  }
  return QUESTION_TYPE_ORDER
    .filter(qtype => (counts.get(qtype) ?? 0) > 0)
    .map(qtype => ({
      qtype,
      label: QUESTION_TYPE_META[qtype].label,
      count: counts.get(qtype) ?? 0,
    }));
}
