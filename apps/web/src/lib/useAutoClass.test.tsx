// @vitest-environment jsdom
import React from 'react';
import {afterEach,expect,it,vi} from 'vitest';
import {act,cleanup,render,screen} from '@testing-library/react';
import {TeacherCacheProvider} from './teacherCache';
import {useAutoClass} from './useAutoClass';

afterEach(()=>{cleanup();vi.useRealTimers();vi.unstubAllGlobals();});

function Probe(){
 const value=useAutoClass();
 return <div data-testid="auto-class">{value??'none'}</div>;
}

it('fetches timetable and period-times once while recalculating autoClass every 60s locally',async()=>{
 vi.useFakeTimers();
 vi.setSystemTime(new Date('2026-12-28T00:35:00Z')); // Monday 07:35 UTC+7 -> S1

 const fetchMock=vi.fn(async(path:string)=>{
  if(path==='/api/teacher/timetable'){
   return Response.json({
    versions:[{
     from:'2026-09-01',
     cells:{'1':['4.1','4.2','','','','','',''],'2':['','','','','','','',''],'3':['','','','','','','',''],'4':['','','','','','','',''],'5':['','','','','','','','']}
    }]
   });
  }
  if(path==='/api/teacher/period-times'){
   return Response.json({times:['07h30-08h05','08h10-08h45','','','','','','']});
  }
  return Response.json({});
 });
 vi.stubGlobal('fetch',fetchMock);

 render(<TeacherCacheProvider><Probe/></TeacherCacheProvider>);
 await act(async()=>{await Promise.resolve();await Promise.resolve();});
 expect(screen.getByTestId('auto-class').textContent).toBe('4.1');
 expect(fetchMock).toHaveBeenCalledTimes(2);

 // Advance 36 minutes (36 ticks of 60s) into S2 (08:11 UTC+7)
 for(let i=0;i<36;i++){
  await act(async()=>{vi.advanceTimersByTime(60_000);});
 }
 expect(screen.getByTestId('auto-class').textContent).toBe('4.2');
 expect(fetchMock).toHaveBeenCalledTimes(2);
});
