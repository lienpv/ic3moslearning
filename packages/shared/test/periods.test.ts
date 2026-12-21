import {describe,expect,it} from 'vitest';
import {attState,endPeriod,isActive,normalizePeriods,startPeriod} from '../src/periods';

describe('enrollment periods',()=>{
 it('treats an empty history as active and creates a bounded period when that learner leaves',()=>{
  const ended=endPeriod([],'2026-10-12');
  expect(ended).toEqual([{from:null,off:'2026-10-12'}]);
  expect(isActive(ended,'2026-10-11')).toBe(true);
  expect(isActive(ended,'2026-10-12')).toBe(false);
  expect(attState(ended,'2026-10-12')).toEqual({state:'off',since:'2026-10-12'});
 });
 it('merges adjacent periods when a learner returns and preserves later leave/return cycles',()=>{
  let periods=endPeriod([],'2026-10-12');
  periods=startPeriod(periods,'2026-10-12');
  expect(periods).toEqual([{from:null,off:null}]);
  periods=endPeriod(periods,'2026-10-15');
  periods=startPeriod(periods,'2026-10-18');
  expect(normalizePeriods(periods)).toEqual([{from:null,off:'2026-10-15'},{from:'2026-10-18',off:null}]);
  expect(isActive(periods,'2026-10-16')).toBe(false);
  expect(isActive(periods,'2026-10-18')).toBe(true);
 });
});
