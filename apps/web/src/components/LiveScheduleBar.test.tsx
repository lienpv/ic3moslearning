// @vitest-environment jsdom
import React from 'react';
import {afterEach,expect,it,vi} from 'vitest';
import {act,cleanup,render,screen} from '@testing-library/react';
import {TeacherCacheProvider} from '../lib/teacherCache';
import {LiveScheduleBar} from './LiveScheduleBar';

const classes=[
 {id:'c-410',name:'4.10',grade:4,note:'',locked:true,students:30,schoolId:'s1',schoolName:'Trường A'}
];

function mockSchedule(){
 const fetchMock=vi.fn(async(path:string)=>{
  if(path==='/api/teacher/timetable'){
   return Response.json({
    versions:[{
     name:'HK1',
     from:'2026-09-01',
     cells:{
      '1':Array(8).fill(''),
      '2':Array(8).fill(''),
      '3':['','','','','','4.10','4.10',''],
      '4':Array(8).fill(''),
      '5':Array(8).fill('')
     }
    }]
   });
  }
  if(path==='/api/teacher/period-times'){
   return Response.json({
    times:['07h30-08h05','08h10-08h45','08h55-09h30','09h35-10h10','10h15-10h50','14h00-14h35','14h40-15h15','15h25-16h00']
   });
  }
  return Response.json({});
 });
 vi.stubGlobal('fetch',fetchMock);
 return fetchMock;
}

afterEach(()=>{cleanup();vi.useRealTimers();vi.unstubAllGlobals();});

it('shows merged consecutive periods, countdown, and ticking live clock matching the mockup',async()=>{
 vi.useFakeTimers();
 vi.setSystemTime(new Date('2026-12-30T07:05:15Z')); // Wed 14:05:15 UTC+7
 const fetchMock=mockSchedule();

 render(<TeacherCacheProvider><LiveScheduleBar classes={classes}/></TeacherCacheProvider>);
 await act(async()=>{await Promise.resolve();await Promise.resolve();});

 expect(screen.getByText('LỚP ĐANG HỌC')).toBeTruthy();
 expect(screen.getByText('4.10')).toBeTruthy();
 expect(screen.getByText('TIẾT 6+7')).toBeTruthy();
 expect(screen.getByText('14h00 – 15h15')).toBeTruthy();
 expect(screen.getByText('CÒN LẠI')).toBeTruthy();
 expect(screen.getByText('69:45')).toBeTruthy();
 expect(screen.getByText('HIỆN TẠI')).toBeTruthy();
 expect(screen.getByText('14:05:15')).toBeTruthy();

 await act(async()=>{vi.advanceTimersByTime(1000);});
 expect(screen.getByText('69:44')).toBeTruthy();
 expect(screen.getByText('14:05:16')).toBeTruthy();
 expect(fetchMock).toHaveBeenCalledTimes(2);
});

it('stays active across the short break between merged consecutive periods',async()=>{
 vi.useFakeTimers();
 vi.setSystemTime(new Date('2026-12-30T07:37:00Z')); // Wed 14:37:00 UTC+7 (break between C1 & C2)
 mockSchedule();

 render(<TeacherCacheProvider><LiveScheduleBar classes={classes}/></TeacherCacheProvider>);
 await act(async()=>{await Promise.resolve();await Promise.resolve();});

 expect(screen.getByText('LỚP ĐANG HỌC')).toBeTruthy();
 expect(screen.getByText('TIẾT 6+7')).toBeTruthy();
 expect(screen.getByText('38:00')).toBeTruthy();
});

it('shows upcoming class countdown before period starts',async()=>{
 vi.useFakeTimers();
 vi.setSystemTime(new Date('2026-12-30T06:55:10Z')); // Wed 13:55:10 UTC+7 (4m50s before C1)
 mockSchedule();

 render(<TeacherCacheProvider><LiveScheduleBar classes={classes}/></TeacherCacheProvider>);
 await act(async()=>{await Promise.resolve();await Promise.resolve();});

 expect(screen.getByText('LỚP SẮP HỌC')).toBeTruthy();
 expect(screen.getByText('4.10')).toBeTruthy();
 expect(screen.getByText('TIẾT 6+7')).toBeTruthy();
 expect(screen.getByText('BẮT ĐẦU SAU')).toBeTruthy();
 expect(screen.getByText('04:50')).toBeTruthy();
 expect(screen.getByText('13:55:10')).toBeTruthy();
});

it('shows idle state with live clock outside school hours',async()=>{
 vi.useFakeTimers();
 vi.setSystemTime(new Date('2026-12-30T12:30:05Z')); // Wed 19:30:05 UTC+7
 mockSchedule();

 render(<TeacherCacheProvider><LiveScheduleBar classes={classes}/></TeacherCacheProvider>);
 await act(async()=>{await Promise.resolve();await Promise.resolve();});

 expect(screen.getByText('Ngoài giờ học')).toBeTruthy();
 expect(screen.getByText('HIỆN TẠI')).toBeTruthy();
 expect(screen.getByText('19:30:05')).toBeTruthy();
});
