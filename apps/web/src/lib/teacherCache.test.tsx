// @vitest-environment jsdom
import React from 'react';
import {afterEach,describe,expect,it,vi} from 'vitest';
import {cleanup,render,screen} from '@testing-library/react';
import {TeacherCache,TeacherCacheProvider,useTeacherCache} from './teacherCache';

afterEach(()=>{cleanup();vi.useRealTimers();});

describe('TeacherCache',()=>{
 it('caches responses within TTL, deduplicates inflight requests, and invalidates by prefix',async()=>{
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-12-30T05:00:00Z'));
  const cache=new TeacherCache();
  let calls=0;
  const loader=async()=>{calls++;return {value:calls};};

  const [a,b]=await Promise.all([
   cache.fetch('autoClass:schedule',loader,{ttlMs:60_000}),
   cache.fetch('autoClass:schedule',loader,{ttlMs:60_000})
  ]);
  expect(a).toEqual({value:1});
  expect(b).toEqual({value:1});
  expect(calls).toBe(1);

  expect(await cache.fetch('autoClass:schedule',loader,{ttlMs:60_000})).toEqual({value:1});
  expect(calls).toBe(1);

  vi.advanceTimersByTime(60_001);
  expect(await cache.fetch('autoClass:schedule',loader,{ttlMs:60_000})).toEqual({value:2});
  expect(calls).toBe(2);

  cache.set('results:rows:2026-12-30',[{id:1}]);
  cache.set('stats:teaching:2026-12',{month:'2026-12'});
  cache.invalidate('results:');
  expect(cache.get('results:rows:2026-12-30')).toBeUndefined();
  expect(cache.get('stats:teaching:2026-12')?.data).toEqual({month:'2026-12'});
 });

 it('isolates cache instances across TeacherCacheProvider remounts',()=>{
  function Probe({label}:{label:string}){
   const cache=useTeacherCache();
   const seen=cache?.get<string>('k')?.data??'empty';
   if(cache&&seen==='empty')cache.set('k',label);
   return <div>{seen}</div>;
  }
  const view=render(<TeacherCacheProvider><Probe label="teacher-1"/></TeacherCacheProvider>);
  expect(screen.getByText('empty')).toBeTruthy();
  view.rerender(<TeacherCacheProvider><Probe label="teacher-1"/></TeacherCacheProvider>);
  expect(screen.getByText('teacher-1')).toBeTruthy();
  view.unmount();

  render(<TeacherCacheProvider><Probe label="teacher-2"/></TeacherCacheProvider>);
  expect(screen.getByText('empty')).toBeTruthy();
 });
});
