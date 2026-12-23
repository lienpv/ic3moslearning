// @vitest-environment jsdom
import React from 'react';
import {afterEach,beforeEach,expect,it,vi} from 'vitest';
import {act,cleanup,fireEvent,render,screen,waitFor,within} from '@testing-library/react';
import AttendancePage from './AttendancePage';
import type {AttendanceData} from './attendanceModel';

const day=()=>new Date(Date.now()+7*60*60*1000).toISOString().slice(0,10);
const prior=(value:string)=>{const date=new Date(value+'T00:00:00Z');date.setUTCDate(date.getUTCDate()-1);return date.toISOString().slice(0,10);};
const classes=[{id:'class-42',name:'4.2',grade:4,note:'',locked:true,students:3}];
function fixture():AttendanceData{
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
beforeEach(()=>{vi.useRealTimers();localStorage.clear();});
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
 fireEvent.click(screen.getByRole('button',{name:/Sửa buổi 1/}));await screen.findByRole('heading',{name:'Sửa buổi 1'});
 fireEvent.click(screen.getByRole('checkbox',{name:'Có mặt Học sinh có mặt'}));
 fireEvent.click(screen.getByRole('button',{name:'Lưu điểm danh'}));
 await waitFor(()=>expect(requests.some(value=>value.path.includes('/attendance')&&value.body)).toBe(true));
 const write=requests.find(value=>value.path.includes('/attendance')&&value.body)!;
 expect(JSON.parse(write.body!)).toMatchObject({n:1,absent:['student-a','student-c'],requestId:expect.any(String)});
});

it('keeps off as an enrollment change and hides it for make-up attendance',async()=>{
 const requests=mockFetch();render(<AttendancePage classes={classes}/>);
 await screen.findByRole('button',{name:/Sửa buổi 2/});
 fireEvent.click(screen.getByRole('button',{name:/Sửa buổi 2/}));await screen.findByRole('heading',{name:'Sửa buổi 2'});
 expect(screen.queryByRole('button',{name:'Nghỉ học'})).toBeNull();
 fireEvent.click(screen.getByRole('button',{name:/Buổi mới/}));await waitFor(()=>expect(screen.queryByRole('heading',{name:'Sửa buổi 2'})).toBeNull());
 fireEvent.click(screen.getAllByRole('button',{name:'Nghỉ học'})[0]);
 fireEvent.click(screen.getByRole('button',{name:'Lưu điểm danh'}));await screen.findByRole('alertdialog');expect(requests.some(value=>value.body)).toBe(false);fireEvent.click(screen.getByRole('button',{name:'Lưu'}));
 await waitFor(()=>expect(requests.some(value=>value.path.includes('/attendance')&&value.body)).toBe(true));
 const write=JSON.parse(requests.find(value=>value.path.includes('/attendance')&&value.body)!.body!);
 expect(write.off).toContain('student-a');expect(write.absent).not.toContain('student-a');
});

it('shows save errors without clearing the selected attendance editor',async()=>{
 mockFetch({failSave:true});render(<AttendancePage classes={classes}/>);
 await screen.findByRole('button',{name:/Sửa buổi 1/});
 fireEvent.click(screen.getByRole('button',{name:/Sửa buổi 1/}));await screen.findByRole('heading',{name:'Sửa buổi 1'});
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

it('shows all dates, copies only the latest regular absence, and opens history without refetching',async()=>{
 const current=day(),older=prior(current),older2=prior(older),response=fixture();response.sessions.push({...response.sessions[0],id:'old',day:older,n:3,slot:'C1',periods:2});
 const fetch=vi.fn(async(path:string)=>Response.json(path.includes('/attendance')?response:path.endsWith('/timetable')?{versions:[]}:{times:Array(8).fill('')}));vi.stubGlobal('fetch',fetch);
 const view=render(<AttendancePage classes={classes}/>);await screen.findByText(/Số tiết lớp đã học:/);
 expect(screen.getByText('Số tiết lớp đã học:').textContent).toContain('5 tiết');expect(screen.getByRole('checkbox',{name:'Có mặt Học sinh vắng'})).toHaveProperty('checked',false);
 expect(screen.getByText(/Đã chép danh sách vắng từ buổi S1/)).toBeTruthy();
 fireEvent.click(screen.getByRole('button',{name:'Sửa buổi 3, '+older.slice(8,10)+'/'+older.slice(5,7)}));await screen.findByRole('heading',{name:'Sửa buổi 3'});
 expect(screen.getByLabelText('Ngày điểm danh')).toHaveProperty('value',older);expect(screen.getByLabelText('Ngày buổi điểm danh')).toHaveProperty('value',older);
 expect(view.container.querySelectorAll('thead .attendance-grid-history')).toHaveLength(2);
 fireEvent.change(screen.getByLabelText('Ngày điểm danh'),{target:{value:older2}});await waitFor(()=>expect(screen.getByLabelText('Ngày điểm danh')).toHaveProperty('value',older2));
 expect(fetch.mock.calls.filter(([path])=>path.includes('/attendance'))).toHaveLength(1);expect(view.container.querySelectorAll('thead .attendance-grid-history')).toHaveLength(3);
});
it('guards unsaved edits before changing day and retains changes when the teacher stays',async()=>{
 mockFetch();render(<AttendancePage classes={classes}/>);await screen.findByRole('button',{name:'Lưu điểm danh'});
 fireEvent.click(screen.getByRole('checkbox',{name:'Có mặt Học sinh có mặt'}));
 const older=prior(day());fireEvent.change(screen.getByLabelText('Ngày điểm danh'),{target:{value:older}});await screen.findByRole('alertdialog');
 fireEvent.click(screen.getByRole('button',{name:'Quay lại'}));await waitFor(()=>expect(screen.queryByRole('alertdialog')).toBeNull());
 expect(screen.getByLabelText('Ngày điểm danh')).toHaveProperty('value',day());expect(screen.getByRole('checkbox',{name:'Có mặt Học sinh có mặt'})).toHaveProperty('checked',false);
 fireEvent.change(screen.getByLabelText('Ngày điểm danh'),{target:{value:older}});await screen.findByRole('alertdialog');fireEvent.click(screen.getByRole('button',{name:'Bỏ thay đổi'}));
 await waitFor(()=>expect(screen.getByLabelText('Ngày điểm danh')).toHaveProperty('value',older));expect(screen.getByRole('checkbox',{name:'Có mặt Học sinh có mặt'})).toHaveProperty('checked',true);
});
it('updates the preview by clicking a row and lets the teacher undo a pending leave',async()=>{
 mockFetch();const {container}=render(<AttendancePage classes={classes}/>);await screen.findByRole('button',{name:'Lưu điểm danh'});
 const row=container.querySelector('tr[data-student-id="student-c"]')!;fireEvent.click(row.querySelector('th')!);
 expect(row.querySelector('.attendance-grid-preview')?.textContent).toBe('v');expect(screen.getByRole('checkbox',{name:'Có mặt Học sinh có mặt'})).toHaveProperty('checked',false);
 fireEvent.click(within(row as HTMLElement).getByRole('button',{name:'Nghỉ học'}));expect(row.querySelector('.attendance-grid-preview')?.textContent).toBe('N');expect(row.classList.contains('attendance-grid-inactive')).toBe(true);expect(within(row as HTMLElement).getByRole('checkbox')).toHaveProperty('disabled',true);
 fireEvent.click(within(row as HTMLElement).getByRole('button',{name:'Bỏ nghỉ học'}));expect(row.querySelector('.attendance-grid-preview')?.textContent).toBe('x');expect(row.classList.contains('attendance-grid-active')).toBe(true);expect(within(row as HTMLElement).getByRole('checkbox')).toHaveProperty('disabled',false);
 expect(within(row as HTMLElement).getByRole('checkbox')).toHaveProperty('disabled',false);
});
it('supplements a not-yet-active student from the selected attendance date',async()=>{
 const requests=mockFetch();render(<AttendancePage classes={classes}/>);await screen.findByRole('button',{name:'Lưu điểm danh'});
 fireEvent.click(screen.getByRole('checkbox',{name:'Bổ sung Học sinh chưa vào'}));fireEvent.click(screen.getByRole('button',{name:'Lưu điểm danh'}));
 await waitFor(()=>expect(requests.some(value=>value.body)).toBe(true));expect(JSON.parse(requests.find(value=>value.body)!.body!)).toMatchObject({supplement:[{studentId:'student-b',from:day()}]});
});
it('opens a date dialog before returning an inactive student and allows canceling',async()=>{
 const response=fixture();response.students[0].periods=[{from:null,off:prior(day())}];const writes:any[]=[];
 vi.stubGlobal('fetch',vi.fn(async(path:string,init?:RequestInit)=>{if(init?.method==='POST'){writes.push(JSON.parse(String(init.body)));return new Response(null,{status:204});}return Response.json(path.includes('/attendance')?response:path.endsWith('/timetable')?{versions:[]}:{times:Array(8).fill('')});}));
 render(<AttendancePage classes={classes}/>);await screen.findByRole('button',{name:'Học lại'});fireEvent.click(screen.getByRole('button',{name:'Học lại'}));const dialog=await screen.findByRole('dialog');
 fireEvent.click(within(dialog).getByRole('button',{name:'Hủy'}));expect(writes).toHaveLength(0);
 fireEvent.click(screen.getByRole('button',{name:'Học lại'}));const again=await screen.findByRole('dialog'),future=new Date(Date.parse(day())+86400000).toISOString().slice(0,10);fireEvent.change(screen.getByLabelText('Ngày học lại'),{target:{value:future}});fireEvent.click(within(again).getByRole('button',{name:'Học lại'}));
 await waitFor(()=>expect(writes).toEqual([{studentId:'student-a',day:future}]));
});
it('keeps the acknowledged session number if refreshing fails, and reloads without another write',async()=>{
 let written=false,failRead=true;const writes:any[]=[];vi.stubGlobal('fetch',vi.fn(async(path:string,init?:RequestInit)=>{
  if(path.includes('/attendance')&&init?.method==='PUT'){written=true;writes.push(JSON.parse(String(init.body)));return Response.json({n:4});}
  if(path.includes('/attendance'))return written&&failRead?Response.json({error:'Lỗi đọc sau lưu'},{status:503}):Response.json(fixture());
  return Response.json(path.endsWith('/timetable')?{versions:[]}:{times:Array(8).fill('')});
 }));render(<AttendancePage classes={classes}/>);await screen.findByRole('button',{name:'Lưu điểm danh'});fireEvent.click(screen.getByRole('button',{name:'Lưu điểm danh'}));await screen.findByRole('alert');
 failRead=false;fireEvent.click(screen.getByRole('button',{name:'Tải lại'}));await waitFor(()=>expect(screen.queryByRole('alert')).toBeNull());expect(writes).toHaveLength(1);
});
it('refreshes added students without discarding an edited draft or its selected session',async()=>{
 let response=fixture();vi.stubGlobal('fetch',vi.fn(async(path:string)=>Response.json(path.includes('/attendance')?response:path.endsWith('/timetable')?{versions:[]}:{times:Array(8).fill('')})));
 const view=render(<AttendancePage classes={classes} revision={0}/>);await screen.findByRole('button',{name:'Lưu điểm danh'});fireEvent.click(screen.getByRole('button',{name:/Sửa buổi 1/}));await screen.findByRole('heading',{name:'Sửa buổi 1'});
 fireEvent.click(screen.getByRole('checkbox',{name:'Có mặt Học sinh có mặt'}));response={...response,students:[...response.students,{id:'new',fullName:'Học sinh mới thêm',periods:[]}]};
 view.rerender(<AttendancePage classes={classes} revision={1}/>);await screen.findByRole('checkbox',{name:'Có mặt Học sinh mới thêm'});
 expect(screen.getByRole('heading',{name:'Sửa buổi 1'})).toBeTruthy();expect(screen.getByRole('checkbox',{name:'Có mặt Học sinh có mặt'})).toHaveProperty('checked',false);expect(screen.getByRole('checkbox',{name:'Có mặt Học sinh mới thêm'})).toHaveProperty('checked',true);
});

it('initializes the copied draft correctly when React StrictMode repeats mount effects',async()=>{
 mockFetch();render(<React.StrictMode><AttendancePage classes={classes}/></React.StrictMode>);await screen.findByRole('button',{name:'Lưu điểm danh'});
 expect(screen.getByText(/Đã chép danh sách vắng từ buổi S1/)).toBeTruthy();expect(screen.getByRole('checkbox',{name:'Có mặt Học sinh vắng'})).toHaveProperty('checked',false);expect(screen.getByLabelText('Số tiết')).toHaveProperty('value','2');
});

it('groups and naturally orders classes and saves the attendance login checkbox for its own class',async()=>{
 const requests=mockFetch();render(<AttendancePage classes={[{...classes[0],id:'4-10',name:'4.10'},{...classes[0],id:'3-2',grade:3,name:'3.2'},classes[0]]}/>);await screen.findByRole('button',{name:'Lưu điểm danh'});
 const select=screen.getByRole('combobox',{name:'Lớp điểm danh'});expect(within(select).getAllByRole('group').map(value=>value.getAttribute('label'))).toEqual(['Khối 3','Khối 4']);expect(within(select).getAllByRole('option').map(value=>value.textContent)).toEqual(['— Chọn lớp —','3.2','4.2','4.10']);
 fireEvent.click(screen.getByRole('checkbox',{name:'Đăng nhập theo điểm danh'}));await waitFor(()=>expect(requests.some(value=>value.body&&JSON.parse(value.body).locked===false)).toBe(true));
});

it('keeps attendance editable while its login mode is being saved',async()=>{
 let finish!:(response:Response)=>void;const reads:string[]=[];
 vi.stubGlobal('fetch',vi.fn(async(path:string,init?:RequestInit)=>{
  if(path==='/api/teacher/classes/class-42'&&init?.method==='PUT')return new Promise<Response>(resolve=>{finish=resolve;});
  reads.push(path);return Response.json(path.endsWith('/attendance')?fixture():path.endsWith('/timetable')?{versions:[]}:{times:Array(8).fill('')});
 }));
 const view=render(<AttendancePage classes={classes}/>);const save=await screen.findByRole('button',{name:'Lưu điểm danh'}),table=view.container.querySelector('table');
 const mode=screen.getByRole('checkbox',{name:'Đăng nhập theo điểm danh'}),student=screen.getByRole('checkbox',{name:'Có mặt Học sinh có mặt'});
 fireEvent.click(mode);
 expect(student).toHaveProperty('disabled',false);expect(save).toHaveProperty('disabled',false);expect(save.textContent).toBe('Lưu điểm danh');expect(mode).toHaveProperty('checked',false);expect(mode).toHaveProperty('disabled',true);
 fireEvent.click(student);expect(student).toHaveProperty('checked',false);
 await act(async()=>finish(new Response(null,{status:204})));await waitFor(()=>expect(mode).toHaveProperty('disabled',false));
 expect(mode).toHaveProperty('checked',false);expect(student).toHaveProperty('checked',false);expect(view.container.querySelector('table')).toBe(table);expect(reads.filter(path=>path.endsWith('/attendance'))).toHaveLength(1);
});
it('rolls back only the login-mode checkbox when its save fails',async()=>{
 let finish!:(response:Response)=>void;vi.stubGlobal('fetch',vi.fn(async(path:string,init?:RequestInit)=>{
  if(path==='/api/teacher/classes/class-42'&&init?.method==='PUT')return new Promise<Response>(resolve=>{finish=resolve;});
  return Response.json(path.endsWith('/attendance')?fixture():path.endsWith('/timetable')?{versions:[]}:{times:Array(8).fill('')});
 }));render(<AttendancePage classes={classes}/>);await screen.findByRole('button',{name:'Lưu điểm danh'});
 const mode=screen.getByRole('checkbox',{name:'Đăng nhập theo điểm danh'});fireEvent.click(mode);expect(mode).toHaveProperty('checked',false);
 const student=screen.getByRole('checkbox',{name:'Có mặt Học sinh có mặt'});fireEvent.click(student);
 await act(async()=>finish(Response.json({error:'Chưa lưu được chế độ đăng nhập.'},{status:409})));await screen.findByRole('alert');
 expect(mode).toHaveProperty('checked',true);expect(student).toHaveProperty('checked',false);expect(student).toHaveProperty('disabled',false);
});
it('keeps the confirmed login mode when an older attendance read finishes afterward',async()=>{
 let modeDone!:(response:Response)=>void,readDone!:(response:Response)=>void;let reads=0;
 vi.stubGlobal('fetch',vi.fn(async(path:string,init?:RequestInit)=>{
  if(path==='/api/teacher/classes/class-42'&&init?.method==='PUT')return new Promise<Response>(resolve=>{modeDone=resolve;});
  if(path.endsWith('/attendance')&&init?.method==='PUT')return Response.json({n:1});
  if(path.endsWith('/attendance')){if(++reads===1)return Response.json(fixture());return new Promise<Response>(resolve=>{readDone=resolve;});}
  return Response.json(path.endsWith('/timetable')?{versions:[]}:{times:Array(8).fill('')});
 }));render(<AttendancePage classes={classes}/>);await screen.findByRole('button',{name:'Lưu điểm danh'});
 fireEvent.click(screen.getByRole('checkbox',{name:'Đăng nhập theo điểm danh'}));fireEvent.click(screen.getByRole('button',{name:'Lưu điểm danh'}));
 await waitFor(()=>expect(reads).toBe(2));await act(async()=>modeDone(new Response(null,{status:204})));
 const refreshed=fixture();refreshed.students.push({id:'added',fullName:'Học sinh vừa cập nhật',periods:[]});
 await act(async()=>readDone(Response.json(refreshed)));await screen.findByRole('checkbox',{name:'Có mặt Học sinh vừa cập nhật'});
 expect(screen.getByRole('checkbox',{name:'Đăng nhập theo điểm danh'})).toHaveProperty('checked',false);
});

it('rejects future days from both date controls without losing the current attendance draft',async()=>{
 const requests=mockFetch();render(<AttendancePage classes={classes}/>);await screen.findByRole('button',{name:'Lưu điểm danh'});
 const future=new Date(Date.parse(day())+2*86400000).toISOString().slice(0,10);fireEvent.click(screen.getByRole('checkbox',{name:'Có mặt Học sinh có mặt'}));
 fireEvent.change(screen.getByLabelText('Ngày điểm danh'),{target:{value:future}});expect(await screen.findByRole('alert')).toHaveProperty('textContent','Không thể điểm danh cho ngày tương lai.');
 expect(screen.getByLabelText('Ngày điểm danh')).toHaveProperty('value',day());expect(screen.getByLabelText('Ngày điểm danh').getAttribute('max')).toBe(day());
 fireEvent.change(screen.getByLabelText('Ngày buổi điểm danh'),{target:{value:future}});expect(screen.getByLabelText('Ngày buổi điểm danh')).toHaveProperty('value',day());expect(screen.getByLabelText('Ngày buổi điểm danh').getAttribute('max')).toBe(day());
 expect(screen.getByRole('checkbox',{name:'Có mặt Học sinh có mặt'})).toHaveProperty('checked',false);expect(requests.filter(request=>request.body)).toHaveLength(0);
});
it('lets the teacher inspect a legacy future column but disables saving it',async()=>{
 const response=fixture(),future=new Date(Date.parse(day())+2*86400000).toISOString().slice(0,10);response.sessions.push({...response.sessions[0],id:'old-future',day:future,n:3});
 vi.stubGlobal('fetch',vi.fn(async(path:string)=>Response.json(path.endsWith('/attendance')?response:path.endsWith('/timetable')?{versions:[]}:{times:Array(8).fill('')})));
 render(<AttendancePage classes={classes}/>);fireEvent.click(await screen.findByRole('button',{name:/Sửa buổi 3/}));await screen.findByRole('heading',{name:'Sửa buổi 3'});
 expect(screen.getByRole('button',{name:'Lưu điểm danh'})).toHaveProperty('disabled',true);expect(screen.getByRole('button',{name:'Xóa buổi này'})).toHaveProperty('disabled',false);
});
