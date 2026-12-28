import { expect, it } from 'vitest';
import { gradeHot, gradeQuestion, assertQuizReady } from '../../functions/api/grading/grade';
import { validateQuestion } from '../../functions/api/lib/questionRules';

const region = { x: 10, y: 20, w: 30, h: 40 };

it('grades hotspot dots inclusively on the region boundary and rejects invalid or extra dots', () => {
  expect(gradeHot(region, [{ x: 25, y: 40 }], 50)).toEqual({ earned: 50, max: 50 });
  expect(gradeHot(region, [{ x: 10, y: 20 }, { x: 40, y: 60 }], 50)).toEqual({ earned: 50, max: 50 });
  expect(gradeHot(region, [{ x: 25, y: 40 }, { x: 41, y: 60 }], 50)).toEqual({ earned: 0, max: 50 });
  expect(gradeHot(region, [], 50)).toEqual({ earned: 0, max: 50 });
  expect(gradeHot(region, [{ x: Number.NaN, y: 25 }], 50)).toEqual({ earned: 0, max: 50 });
  expect(gradeHot(region, [{ x: -1, y: 25 }], 50)).toEqual({ earned: 0, max: 50 });
  expect(gradeHot(region, [{ x: 101, y: 25 }], 50)).toEqual({ earned: 0, max: 50 });
  expect(gradeHot(region, 'bad', 50)).toEqual({ earned: 0, max: 50 });
  expect(gradeHot(region, null, 50)).toEqual({ earned: 0, max: 50 });
  const tooMany = Array.from({ length: 51 }, () => ({ x: 25, y: 40 }));
  expect(gradeHot(region, tooMany, 50)).toEqual({ earned: 0, max: 50 });

  expect(gradeQuestion({ id: 'h1', qtype: 'hot', required: true, options: [], rows: null, answer: region, points: 50 }, [{ x: 20, y: 30 }])).toEqual({ questionId: 'h1', earned: 50, max: 50 });
});

it('validates hotspot question rules and readiness', () => {
  const validPath = 'teacher/00000000-0000-0000-0000-000000000001/' + 'a'.repeat(64);
  expect(validateQuestion({ qtype: 'hot', body: 'Bấm vào nút Lưu', image: validPath, options: [], answer: region, points: 10 })).toBeNull();
  expect(validateQuestion({ qtype: 'hot', body: 'Thiếu ảnh', image: null, options: [], answer: region, points: 10 })).toContain('ảnh');
  expect(validateQuestion({ qtype: 'hot', body: 'Tràn biên', image: validPath, options: [], answer: { x: 80, y: 20, w: 30, h: 10 }, points: 10 })).toContain('vùng');
  expect(() => assertQuizReady([{ id: 'h1', qtype: 'hot', required: true, options: [], rows: null, answer: region, points: 10 }])).not.toThrow();
  expect(() => assertQuizReady([{ id: 'h1', qtype: 'hot', required: true, options: [], rows: null, answer: { x: 80, y: 0, w: 30, h: 10 }, points: 10 }])).toThrow('QUIZ_NOT_READY');
});
