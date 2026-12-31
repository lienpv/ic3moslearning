import { describe, expect, it } from 'vitest';
import {
  deselectType,
  pickRandomQuestionIds,
  questionContentSignature,
  selectAllEligible,
  summarizeByType,
  toggleTypeSelection,
} from './questionPicker';

describe('questionPicker helpers', () => {
  it('computes identical content signatures ignoring whitespace, case, and cb answer order', () => {
    const a = questionContentSignature({
      qtype: 'cb',
      body: '  Chọn các   thiết bị nhập  ',
      options: [{ text: 'Chuột', image: null }, { text: 'Màn hình', image: null }],
      answer: [1, 0],
    });
    const b = questionContentSignature({
      qtype: 'cb',
      body: 'chọn các thiết bị nhập',
      options: [{ text: 'chuột', image: null }, { text: 'màn hình', image: null }],
      answer: [0, 1],
    });
    const c = questionContentSignature({
      qtype: 'cb',
      body: 'chọn các thiết bị nhập',
      options: [{ text: 'Bàn phím', image: null }, { text: 'Màn hình', image: null }],
      answer: [0, 1],
    });
    expect(a).toBe(b);
    expect(a).not.toBe(c);
  });

  it('selects all eligible non-duplicate items and toggles/deselects by question type', () => {
    const items = [
      { id: 'mc1', qtype: 'mc', selectable: true, duplicate: false },
      { id: 'mc2', qtype: 'mc', selectable: true, duplicate: true },
      { id: 'cb1', qtype: 'cb', selectable: true, duplicate: false },
      { id: 'cb2', qtype: 'cb', selectable: true, duplicate: false },
      { id: 'grid1', qtype: 'grid', selectable: false, duplicate: false },
    ];

    const all = selectAllEligible(new Set(), items);
    expect([...all]).toEqual(['mc1', 'cb1', 'cb2']);

    // Toggling cb when all eligible cb are selected removes all cb
    const withoutCb = toggleTypeSelection(all, items, 'cb');
    expect([...withoutCb]).toEqual(['mc1']);

    // Toggling cb again adds eligible cb back
    const withCb = toggleTypeSelection(withoutCb, items, 'cb');
    expect([...withCb]).toEqual(['mc1', 'cb1', 'cb2']);

    // Deselecting mc removes even manually checked duplicates of mc
    withCb.add('mc2');
    const withoutMc = deselectType(withCb, items, 'mc');
    expect([...withoutMc]).toEqual(['cb1', 'cb2']);
  });

  it('picks random eligible ids without duplicates or exceeding pool length', () => {
    const pool = ['q1', 'q2', 'q3', 'q4'];
    const picked = pickRandomQuestionIds(pool, 2, new Set(['q2']), () => 0);
    expect(picked).toHaveLength(2);
    expect(picked).not.toContain('q2');

    const capped = pickRandomQuestionIds(pool, 10, new Set(['q1', 'q3']));
    expect(capped.sort()).toEqual(['q2', 'q4']);
  });

  it('summarizes counts in canonical question type order', () => {
    const summary = summarizeByType([
      { qtype: 'hot' },
      { qtype: 'cb' },
      { qtype: 'mc' },
      { qtype: 'cb' },
      { qtype: 'unsupported' },
    ]);
    expect(summary).toEqual([
      { qtype: 'mc', label: 'Một đáp án', count: 1 },
      { qtype: 'cb', label: 'Nhiều đáp án', count: 2 },
      { qtype: 'hot', label: 'Câu bấm hình', count: 1 },
    ]);
  });
});
