// @vitest-environment jsdom
import React from 'react';
import {afterEach,expect,it,vi} from 'vitest';
import {act,cleanup,render,screen} from '@testing-library/react';
import {TeacherCacheProvider} from './teacherCache';
import {useAutoClass,useAutoSuggestion} from './useAutoClass';
import {suggestClassForSchedule} from '../../../../packages/shared/src/timetable';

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
     name:'HK1',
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

it('disambiguates duplicate class names across schools using each school period times',()=>{
 const versions=[{
  name:'HK1',
  from:'2026-09-01',
  cells:{'1':['4.1','4.2','','','','','',''],'2':[],'3':[],'4':[],'5':[]}
 }];
 const defaultTimes=['07h30-08h05','08h10-08h45','','','','','',''];
 const bySchool={
  s1:['07h30-08h05','08h10-08h45','','','','','',''],
  s2:['07h45-08h20','08h25-09h00','','','','','','']
 };
 const classes=[
  {id:'c-s1-41',name:'4.1',schoolId:'s1',schoolLabel:'Trường A'},
  {id:'c-s2-41',name:'4.1',schoolId:'s2',schoolLabel:'Trường B'},
  {id:'c-s1-42',name:'4.2',schoolId:'s1',schoolLabel:'Trường A'}
 ];
 // Monday 08:10 UTC+7: s1 S1 already ended, s2 S1 is currently active
 const current=suggestClassForSchedule(versions,defaultTimes,bySchool,classes,new Date('2026-12-28T01:10:00Z'),{upcomingWindowMinutes:0});
 expect(current).toMatchObject({classId:'c-s2-41',schoolId:'s2',slot:'S1',status:'current',minutesUntilStart:0});

 // Monday 08:07 UTC+7 with upcoming window: s1 S2 starts in 3 min, wait s2 S1 is active so check when only s1 is present
 const recess=suggestClassForSchedule(versions,defaultTimes,{s1:bySchool.s1},[classes[0],classes[2]],new Date('2026-12-28T01:07:00Z'));
 expect(recess).toMatchObject({classId:'c-s1-42',schoolId:'s1',slot:'S2',status:'upcoming',minutesUntilStart:3});
});

it('does not fetch schedule when useAutoSuggestion is disabled',async()=>{
 const fetchMock=vi.fn(async()=>Response.json({}));
 vi.stubGlobal('fetch',fetchMock);
 function DisabledProbe(){
  const s=useAutoSuggestion([],undefined,{enabled:false});
  return <div data-testid="disabled">{s?s.className:'none'}</div>;
 }
 render(<TeacherCacheProvider><DisabledProbe/></TeacherCacheProvider>);
 await act(async()=>{await Promise.resolve();});
 expect(screen.getByTestId('disabled').textContent).toBe('none');
 expect(fetchMock).not.toHaveBeenCalled();
});
