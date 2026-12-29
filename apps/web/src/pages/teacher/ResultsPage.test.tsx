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
  expect(screen.getByText('Theo TKB')).toBeTruthy();
 }finally{
  vi.useRealTimers();
 }
});