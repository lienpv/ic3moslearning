// @vitest-environment jsdom
import { afterEach, expect, it } from 'vitest';
import { readTeacherPref, resolveSavedClassId, writeTeacherPref } from './teacherPrefs';

afterEach(() => {
  localStorage.clear();
});

it('isolates saved preferences per account', () => {
  writeTeacherPref('school/gv-a', 'bank.grade', '4');
  writeTeacherPref('school/gv-b', 'bank.grade', '5');

  expect(readTeacherPref('school/gv-a', 'bank.grade')).toBe('4');
  expect(readTeacherPref('school/gv-b', 'bank.grade')).toBe('5');
  expect(readTeacherPref('school/gv-c', 'bank.grade')).toBeNull();
});

it('treats undefined accountKey as a safe no-op', () => {
  writeTeacherPref(undefined, 'bank.grade', '4');
  expect(readTeacherPref(undefined, 'bank.grade')).toBeNull();
});

it('recovers gracefully from malformed JSON in localStorage', () => {
  localStorage.setItem('ic3.teacher.prefs.school/gv-a', '{not valid json');
  expect(readTeacherPref('school/gv-a', 'bank.grade')).toBeNull();

  writeTeacherPref('school/gv-a', 'bank.grade', '3');
  expect(readTeacherPref('school/gv-a', 'bank.grade')).toBe('3');
});

it('resolves saved classId preserving explicit all-classes and falling back on deleted class', () => {
  const classes = [{ id: 'c1' }, { id: 'c2' }];
  expect(resolveSavedClassId('', classes, 'c1')).toBe('');
  expect(resolveSavedClassId('c2', classes, 'c1')).toBe('c2');
  expect(resolveSavedClassId('deleted', classes, 'c1')).toBe('c1');
  expect(resolveSavedClassId(null, classes, 'c1')).toBe('c1');
});
