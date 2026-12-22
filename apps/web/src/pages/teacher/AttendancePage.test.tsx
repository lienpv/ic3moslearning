// @vitest-environment jsdom
import React from 'react';
import {afterEach,beforeEach,expect,it,vi} from 'vitest';
import {cleanup,fireEvent,render,screen,waitFor} from '@testing-library/react';
import AttendancePage from './AttendancePage';

const day=()=>new Date(Date.now()+7*60*60*1000).toISOString().slice(0,10);
const prior=(value:string)=>{const date=new Date(value+'T00:00:00Z');date.setUTCDate(date.getUTCDate()-1);return date.toISOString().slice(0,10);};
const classes=[{id:'class-42',name:'4.2',grade:4,note:'',locked:true,students:3}];
function fixture(){
 const current=day(),tomorrow=new Date(Date.parse(current+'T00:00:00Z')+86400000).toISOString().slice(0,10);
 return {locked:true,students:[
  {id:'student-a',fullName:'Học sinh vắng',periods:[]},
  {id:'student-b',fullName:'Học sinh chưa vào',periods:[{from:tomorrow,off:null}]},
  {id:'student-c',fullName:'Học sinh có mặt',periods:[]}
 ],sessions:[
  {id:'session-1',day:current,n:1,slot:'S1',periods:2,makeUpFor:null,absent:['student-a'],unknown:[],source:'web',savedAt:1},
  {id:'session-2',day:current,n:2,slot:'S4',periods:1,makeUpFor:prior(current),absent:[],unknown:[],source:'web',savedAt:2}
 ]};
}
function mockFetch(options:{autoClass?:boolean;failSave?:boolean}={}){
 const payloads:{path:string;body?:string}[]=[];
 vi.stubGlobal('fetch',vi.fn(async(input:string,init?:RequestInit)=>{
  const path=String(input);payloads.push({path,body:init?.body as string|undefined});
  if(path.includes('/attendance')&&init?.method==='PUT')return options.failSave?Response.json({error:'Buổi học trùng tiết.'},{status:400}):new Response(null,{status:200});
  if(path.includes('/attendance'))return Response.json(fixture());
  if(path==='/api/teacher/timetable')return Response.json({versions:options.autoClass?[{name:'T1',from:day(),cells:{'1':['4.6','','','','','','',''],'2':[],'3':[],'4':[],'5':[]}}]:[]});
  if(path==='/api/teacher/period-times')return Response.json({times:options.autoClass?['07h30-08h05','','','','','','','']:Array(8).fill('')});
  return new Response(null,{status:204});
 }));
 return payloads;
}
beforeEach(()=>{vi.useRealTimers();});
afterEach(()=>{cleanup();vi.unstubAllGlobals();vi.useRealTimers();});

it('shows absent and not-yet-active cells and counts periods including make-up sessions',async()=>{
 mockFetch();const {container}=render(<AttendancePage classes={classes}/>);
 await screen.findByText(/Số tiết lớp đã học:/);
 expect(container.querySelector('td[data-cell="absent"]')?.textContent).toBe('v');
 expect(container.querySelectorAll('td[data-cell="none"]').length).toBeGreaterThan(0);
 expect(screen.getByText('Số tiết lớp đã học:').textContent).toContain('3 tiết');
});

it('edits the selected column and sends only unchecked active students as absent',async()=>{
 const requests=mockFetch();render(<AttendancePage classes={classes}/>);
 await screen.findByRole('button',{name:/Sửa buổi 1/});
 fireEvent.click(screen.getByRole('button',{name:/Sửa buổi 1/}));
 fireEvent.click(screen.getByRole('checkbox',{name:'Có mặt Học sinh có mặt'}));
 fireEvent.click(screen.getByRole('button',{name:'Lưu điểm danh'}));
 await waitFor(()=>expect(requests.some(value=>value.path.includes('/attendance')&&value.body)).toBe(true));
 const write=requests.find(value=>value.path.includes('/attendance')&&value.body)!;
 expect(JSON.parse(write.body!)).toMatchObject({n:1,absent:['student-a','student-c'],requestId:expect.any(String)});
});

it('keeps off as an enrollment change and hides it for make-up attendance',async()=>{
 const requests=mockFetch();render(<AttendancePage classes={classes}/>);
 await screen.findByRole('button',{name:/Sửa buổi 2/});
 fireEvent.click(screen.getByRole('button',{name:/Sửa buổi 2/}));
 expect(screen.queryByRole('button',{name:'Nghỉ học'})).toBeNull();
 fireEvent.click(screen.getByRole('button',{name:/Buổi mới/}));
 fireEvent.click(screen.getAllByRole('button',{name:'Nghỉ học'})[0]);
 fireEvent.click(screen.getByRole('button',{name:'Lưu điểm danh'}));
 await waitFor(()=>expect(requests.some(value=>value.path.includes('/attendance')&&value.body)).toBe(true));
 const write=JSON.parse(requests.find(value=>value.path.includes('/attendance')&&value.body)!.body!);
 expect(write.off).toContain('student-a');expect(write.absent).not.toContain('student-a');
});

it('shows save errors without clearing the selected attendance editor',async()=>{
 mockFetch({failSave:true});render(<AttendancePage classes={classes}/>);
 await screen.findByRole('button',{name:/Sửa buổi 1/});
 fireEvent.click(screen.getByRole('button',{name:/Sửa buổi 1/}));
 fireEvent.click(screen.getByRole('button',{name:'Lưu điểm danh'}));
 expect(await screen.findByRole('alert')).toHaveProperty('textContent','Buổi học trùng tiết.');
 expect(screen.getByRole('heading',{name:'Sửa buổi 1'})).toBeTruthy();
});

it('uses the current timetable and period time to select the class automatically',async()=>{
 const now=new Date(),date=day(),weekday=String(new Date(date+'T00:00:00Z').getUTCDay()),minutes=Number(new Date(now.getTime()+7*3600000).toISOString().slice(11,13))*60+Number(new Date(now.getTime()+7*3600000).toISOString().slice(14,16)),clock=`${String(Math.floor(minutes/60)).padStart(2,'0')}h${String(minutes%60).padStart(2,'0')}-${String(Math.floor((minutes+1)/60)).padStart(2,'0')}h${String((minutes+1)%60).padStart(2,'0')}`;
 const requests:{path:string;body?:string}[]=[];
 vi.stubGlobal('fetch',vi.fn(async(input:string,init?:RequestInit)=>{
  const path=String(input);requests.push({path,body:init?.body as string|undefined});
  if(path.includes('/attendance'))return Response.json(fixture());
  if(path==='/api/teacher/timetable')return Response.json({versions:[{name:'T1',from:date,cells:{'1':Array(8).fill(''),'2':Array(8).fill(''),'3':Array(8).fill(''),'4':Array(8).fill(''),'5':Array(8).fill(''),[weekday]:['4.6','','','','','','','']}}]});
  if(path==='/api/teacher/period-times')return Response.json({times:[clock,'','','','','','','']});
  return new Response(null,{status:204});
 }));
 render(<AttendancePage classes={[...classes,{...classes[0],id:'class-46',name:'4.6'}]}/>);
 await waitFor(()=>expect((screen.getByRole('combobox',{name:'Lớp điểm danh'}) as HTMLSelectElement).value).toBe('class-46'));
 expect(requests.some(value=>value.path==='/api/teacher/timetable')).toBe(true);
});

it('requires an explicitly selected makeup-for date and shows that historical roster',async()=>{
 const current=day(),historical=prior(current);
 const students=[{id:'old',fullName:'Đã học ngày cũ',periods:[{from:null,off:current}]},{id:'new',fullName:'Mới vào hôm nay',periods:[{from:current,off:null}]}];
 const writes:Record<string,unknown>[]=[];
 vi.stubGlobal('fetch',vi.fn(async(input:string,init?:RequestInit)=>{
  if(String(input).includes('/attendance')&&init?.method==='PUT'){writes.push(JSON.parse(String(init.body)));return Response.json({});}
  if(String(input).includes('/attendance'))return Response.json({locked:true,students,sessions:[]});
  return Response.json(String(input).endsWith('/timetable')?{versions:[]}:{times:Array(8).fill('')});
 }));
 render(<AttendancePage classes={classes}/>);
 await screen.findByRole('button',{name:'Lưu điểm danh'});
 fireEvent.click(screen.getByRole('checkbox',{name:'Buổi bù'}));
 expect((screen.getByLabelText('Bù cho ngày') as HTMLInputElement).value).toBe('');
 fireEvent.click(screen.getByRole('button',{name:'Lưu điểm danh'}));
 expect(writes).toHaveLength(0);
 fireEvent.change(screen.getByLabelText('Bù cho ngày'),{target:{value:historical}});
 expect(screen.getByRole('checkbox',{name:'Có mặt Đã học ngày cũ'})).toBeTruthy();
 expect(screen.queryByRole('checkbox',{name:'Có mặt Mới vào hôm nay'})).toBeNull();
 fireEvent.click(screen.getByRole('checkbox',{name:'Có mặt Đã học ngày cũ'}));
 fireEvent.click(screen.getByRole('button',{name:'Lưu điểm danh'}));
 await waitFor(()=>expect(writes).toHaveLength(1));
 expect(writes[0]).toMatchObject({day:current,makeUpFor:historical,absent:['old'],off:[],supplement:[]});
});

it('freezes an uncertain write and retries the same request rather than creating another session',async()=>{
 const writes:any[]=[];let fail=true;
 vi.stubGlobal('fetch',vi.fn(async(input:string,init?:RequestInit)=>{
  if(String(input).includes('/attendance')&&init?.method==='PUT'){writes.push(JSON.parse(String(init.body)));return fail?Response.json({error:'Mất phản hồi'},{status:503}):Response.json({n:3});}
  if(String(input).includes('/attendance'))return Response.json(fixture());
  return Response.json(String(input).endsWith('/timetable')?{versions:[]}:{times:Array(8).fill('')});
 }));
 render(<AttendancePage classes={classes}/>);await screen.findByRole('button',{name:'Lưu điểm danh'});
 fireEvent.click(screen.getByRole('button',{name:'Lưu điểm danh'}));await screen.findByRole('alert');
 expect((screen.getByLabelText('Ngày điểm danh') as HTMLInputElement).disabled).toBe(true);
 expect((screen.getByLabelText('Lớp điểm danh') as HTMLSelectElement).disabled).toBe(true);
 expect((screen.getByLabelText('Số tiết') as HTMLSelectElement).disabled).toBe(true);
 fail=false;fireEvent.click(screen.getByRole('button',{name:'Lưu điểm danh'}));
 await waitFor(()=>expect(writes).toHaveLength(2));expect(writes[1]).toEqual(writes[0]);
});
