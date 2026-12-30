// @vitest-environment jsdom
import React from 'react';import {it,expect,vi,afterEach}from 'vitest';import{render,screen,fireEvent,cleanup,act}from '@testing-library/react';import ResultsPage from './ResultsPage';
const catalog={classes:[{id:'a',name:'4.A',grade:4},{id:'b',name:'4.B',grade:4}],students:[],topics:[]}as any;
afterEach(()=>{cleanup();localStorage.clear();vi.unstubAllGlobals();});
it('does not replace the new class results with a slower old class response',async()=>{
 let release:(value:Response)=>void=()=>{};const late=new Promise<Response>(resolve=>release=resolve);
 const rows=(name:string)=>({rows:[{studentId:name,fullName:name,className:'Lớp thử',machine:'',topic:{id:'t',chude:'Thử',test:'Bài thử'},attempts:[]}]});
 vi.stubGlobal('fetch',vi.fn(async(path:string)=>{if(path.includes('/results?'))return path.includes('classId=a')?late:Response.json(rows('Học sinh B'));if(path.includes('/count'))return Response.json({count:1});return Response.json({classes:[]});}));render(<ResultsPage catalog={catalog}/>);fireEvent.change(screen.getByLabelText('Lớp kết quả'),{target:{value:'b'}});await screen.findByText('Học sinh B');await act(async()=>release(Response.json(rows('Học sinh A'))));expect(screen.queryByText('Học sinh A')).toBeNull();
});
it('clears delete confirmation when the target class changes',async()=>{
 vi.stubGlobal('fetch',vi.fn(async(path:string)=>Response.json(path.includes('/results?')?{rows:[]}:path.includes('/count')?{count:1}:{classes:[]})));render(<ResultsPage catalog={catalog}/>);await screen.findByText('Sẽ xóa 1 bài đã nộp');fireEvent.click(screen.getByRole('button',{name:'Xóa bài đã nộp'}));expect(screen.getByRole('button',{name:'Xác nhận xóa'})).toBeTruthy();fireEvent.change(screen.getByLabelText('Lớp kết quả'),{target:{value:'b'}});expect(screen.queryByRole('button',{name:'Xác nhận xóa'})).toBeNull();
});
it('remembers class and task filters per account',async()=>{
 vi.stubGlobal('fetch',vi.fn(async(path:string)=>Response.json(path.includes('/results?')?{rows:[]}:path.includes('/count')?{count:0}:{classes:[]})));
 const first=render(<ResultsPage catalog={catalog} storageKey="s1/gv-a"/>);
 fireEvent.change(screen.getByLabelText('Lớp kết quả'),{target:{value:'b'}});
 fireEvent.change(screen.getByLabelText('Nhiệm vụ'),{target:{value:'3'}});
 first.unmount();

 const second=render(<ResultsPage catalog={catalog} storageKey="s1/gv-a"/>);
 expect((screen.getByLabelText('Lớp kết quả') as HTMLSelectElement).value).toBe('b');
 expect((screen.getByLabelText('Nhiệm vụ') as HTMLSelectElement).value).toBe('3');
 second.unmount();

 render(<ResultsPage catalog={catalog} storageKey="s1/gv-b"/>);
 expect((screen.getByLabelText('Lớp kết quả') as HTMLSelectElement).value).toBe('a');
 expect((screen.getByLabelText('Nhiệm vụ') as HTMLSelectElement).value).toBe('all');
});
it('auto-selects the class scheduled right now from timetable on ResultsPage',async()=>{
 vi.useFakeTimers({shouldAdvanceTime:true});
 vi.setSystemTime(new Date('2026-10-12T00:45:00Z'));
 try{
  vi.stubGlobal('fetch',vi.fn(async(path:string)=>{
   if(path==='/api/teacher/timetable')return Response.json({versions:[{name:'HK1',from:'2026-09-01',cells:{'1':['4.B','','','','','','',''],'2':[],'3':[],'4':[],'5':[]}}]});
   if(path==='/api/teacher/period-times')return Response.json({times:['07h30-08h05','','','','','','','']});
   return Response.json(path.includes('/results?')?{rows:[]}:path.includes('/count')?{count:0}:{classes:[]});
  }));
  const {waitFor}=await import('@testing-library/react');
  render(<ResultsPage catalog={catalog}/>);
  await waitFor(()=>expect((screen.getByLabelText('Lớp kết quả') as HTMLSelectElement).value).toBe('b'));
  expect(screen.queryByText(/Theo TKB/)).toBeNull();
 }finally{
  vi.useRealTimers();
 }
});

it('auto-selects both matching school and class for duplicate names and offers a 1-click jump after manual switch',async()=>{
 vi.useFakeTimers({shouldAdvanceTime:true});
 vi.setSystemTime(new Date('2026-10-12T01:10:00Z')); // Monday 08:10 UTC+7
 try{
  const multiCatalog={
   classes:[
    {id:'a1',name:'4.1',grade:4,schoolId:'s1',schoolName:'Trường A'},
    {id:'b1',name:'4.1',grade:4,schoolId:'s2',schoolName:'Trường B'},
    {id:'b2',name:'4.2',grade:4,schoolId:'s2',schoolName:'Trường B'}
   ],
   students:[],
   topics:[]
  } as any;
  const schools=[
   {id:'s1',name:'Trường A',code:'TA',address:'',phone:'',note:'',aiEnabled:false,examEnabled:false,teachers:1,classes:1,students:0,createdAt:''},
   {id:'s2',name:'Trường B',code:'TB',address:'',phone:'',note:'',aiEnabled:false,examEnabled:false,teachers:1,classes:2,students:0,createdAt:''}
  ];
  vi.stubGlobal('fetch',vi.fn(async(path:string)=>{
   if(path==='/api/teacher/timetable')return Response.json({versions:[{name:'HK1',from:'2026-09-01',cells:{'1':['4.1','','','','','','',''],'2':[],'3':[],'4':[],'5':[]}}]});
   if(path==='/api/teacher/period-times')return Response.json({
    times:['07h30-08h05','','','','','','',''],
    bySchool:{s1:['07h30-08h05','','','','','','',''],s2:['07h45-08h20','','','','','','','']}
   });
   return Response.json(path.includes('/results?')?{rows:[]}:path.includes('/count')?{count:0}:{classes:[]});
  }));
  const {waitFor}=await import('@testing-library/react');
  render(<ResultsPage catalog={multiCatalog} schools={schools}/>);
  await waitFor(()=>{
   expect((screen.getByLabelText('Trường kết quả') as HTMLSelectElement).value).toBe('s2');
   expect((screen.getByLabelText('Lớp kết quả') as HTMLSelectElement).value).toBe('b1');
  });
  fireEvent.change(screen.getByLabelText('Lớp kết quả'),{target:{value:'b2'}});
  expect((screen.getByLabelText('Lớp kết quả') as HTMLSelectElement).value).toBe('b2');
  expect(screen.queryByText(/Theo TKB/)).toBeNull();
 }finally{
  vi.useRealTimers();
 }
});

it('displays completed reports with student name, task badges below the name, and prominent machine number',async()=>{
 vi.stubGlobal('fetch',vi.fn(async(path:string)=>{
  if(path.includes('/reports'))return Response.json({
   classes:[{
    className:'4.10',
    students:[{fullName:'Trần Kim Ngọc',machine:'25',tasks:[1,2],at:'2026-12-30T07:00:00Z'}]
   }]
  });
  if(path.includes('/count'))return Response.json({count:0});
  return Response.json({rows:[]});
 }));
 const {container}=render(<ResultsPage catalog={catalog}/>);
 await screen.findByText('Lớp 4.10');
 const studentBox=container.querySelector('.report-student')!;
 expect(studentBox.querySelector('b')?.textContent).toBe('Trần Kim Ngọc');
 const chips=Array.from(studentBox.querySelectorAll('.report-task-chip')).map(el=>el.textContent);
 expect(chips).toEqual(['NV1','NV2']);
 expect(container.querySelector('.report-machine')?.textContent).toBe('25');
});