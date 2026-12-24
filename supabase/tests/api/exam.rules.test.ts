import {describe,it,expect} from 'vitest';
import{applyViolation,canRedo,clampSettings,deduped}from'../../functions/api/lib/exam.ts';

describe('exam pure rules',()=>{
 it('clamps settings to the approved ranges',()=>{
  expect(clampSettings({maxViolations:0,lockMinutes:999,action:'x'})).toMatchObject({maxViolations:1,lockMinutes:120,action:'redo'});
 });
 it('dedupes events inside 1500 ms and keeps later events',()=>{
  expect(deduped('2026-12-24T10:00:00.000Z','2026-12-24T10:00:01.000Z')).toBe(true);
  expect(deduped('2026-12-24T10:00:00.000Z','2026-12-24T10:00:02.000Z')).toBe(false);
 });
 it('cancels at max and applies lock only for lock action',()=>{
  const settings=clampSettings({on:true,maxViolations:2,lockMinutes:5,action:'lock',fullscreen:false});
  const first=applyViolation({count:0,state:'run',lockUntil:null},settings,'2026-12-24T10:00:00.000Z');
  expect(first.state.count).toBe(1);expect(first.becameDead).toBe(false);
  const second=applyViolation(first.state,settings,'2026-12-24T10:00:02.000Z');
  expect(second.state).toMatchObject({count:2,state:'dead'});expect(second.becameDead).toBe(true);expect(second.state.lockUntil).toBe('2026-12-24T10:05:02.000Z');
 });
 it('redo lock close behavior and ignores violations once dead',()=>{
  const now='2026-12-24T10:00:00.000Z';
  expect(canRedo({count:2,state:'dead',lockUntil:null},clampSettings({action:'redo'}),now)).toBe(true);
  expect(canRedo({count:2,state:'dead',lockUntil:'2026-12-24T10:05:00.000Z'},clampSettings({action:'lock'}),now)).toBe(false);
  expect(canRedo({count:2,state:'dead',lockUntil:'2026-12-24T09:59:00.000Z'},clampSettings({action:'lock'}),now)).toBe(true);
  expect(canRedo({count:2,state:'dead',lockUntil:null},clampSettings({action:'close'}),now)).toBe(false);
  const dead={count:2,state:'dead' as const,lockUntil:null};
  expect(applyViolation(dead,clampSettings({action:'redo',maxViolations:2}),now).state).toBe(dead);
 });
});
