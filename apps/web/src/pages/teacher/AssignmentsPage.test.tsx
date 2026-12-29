// @vitest-environment jsdom
import React from 'react';
import {it,expect,vi,afterEach} from 'vitest';
import {render,screen,fireEvent,cleanup,waitFor,within} from '@testing-library/react';
import AssignmentsPage from './AssignmentsPage';

const catalog={
 classes:[{id:'c',name:'4.A',grade:4}],
 topics:[
  {id:'t1',grade:4,kind:'teacher',ready:true,questions:1,subject:'Thử',title:'Bài 1'},
  {id:'t2',grade:4,kind:'teacher',ready:true,questions:1,subject:'Thử',title:'Bài 2'},
 ],
 students:[],
} as any;

const multiGradeCatalog={
 classes:[
  {id:'c4a',name:'4.A',grade:4},
  {id:'c4b',name:'4.B',grade:4},
  {id:'c5a',name:'5.A',grade:5},
 ],
 topics:[
  {id:'t4-1',grade:4,kind:'teacher',ready:true,questions:1,subject:'Tin 4',title:'Bài 4.1'},
  {id:'t4-2',grade:4,kind:'teacher',ready:true,questions:1,subject:'Tin 4',title:'Bài 4.2'},
  {id:'t5-1',grade:5,kind:'teacher',ready:true,questions:1,subject:'Tin 5',title:'Bài 5.1'},
 ],
 students:[],
} as any;

afterEach(()=>{cleanup();localStorage.clear();vi.unstubAllGlobals();});

it('keeps all items and the zero threshold while editing a multi-topic task',async()=>{
 const writes:any[]=[];
 vi.stubGlobal('fetch',vi.fn(async(_path:string,init?:RequestInit)=>{
  if(init?.method==='PUT'){writes.push(JSON.parse(String(init.body)));return new Response(null,{status:204});}
  return Response.json({tasks:[{no:1,items:[{topicId:'t1',chude:'Thử',test:'Bài 1',times:1,thr:0},{topicId:'t2',chude:'Thử',test:'Bài 2',times:3,thr:900}]}]});
 }));
 render(<AssignmentsPage catalog={catalog}/>);
 fireEvent.click(await screen.findByRole('button',{name:'Sửa'}));
 const dialog=screen.getByRole('dialog');
 expect(within(dialog).getAllByRole('spinbutton').some(input=>(input as HTMLInputElement).value==='0')).toBe(true);
 fireEvent.click(within(dialog).getByRole('button',{name:'Lưu thay đổi'}));
 await waitFor(()=>expect(writes).toHaveLength(1));
 expect(writes[0].items).toEqual([{topicId:'t1',times:1,thr:0},{topicId:'t2',times:3,thr:900}]);
});

it('reuses the same request id after an unknown create response',async()=>{
 const writes:any[]=[];let fail=true;
 vi.stubGlobal('fetch',vi.fn(async(_path:string,init?:RequestInit)=>{
  if(init?.method==='PUT'){writes.push(JSON.parse(String(init.body)));if(fail)throw new TypeError('network');return new Response(null,{status:204});}
  return Response.json({tasks:[]});
 }));
 render(<AssignmentsPage catalog={catalog}/>);
 await screen.findByText('Chưa có nhiệm vụ');
 fireEvent.click(screen.getByRole('button',{name:'Giao nhiệm vụ'}));
 const dialog=screen.getByRole('dialog');
 fireEvent.change(within(dialog).getByLabelText('Bộ đề'),{target:{value:'t1'}});
 fireEvent.click(within(dialog).getByRole('button',{name:'Giao nhiệm vụ'}));
 await screen.findByRole('alert');
 fail=false;
 fireEvent.click(within(dialog).getByRole('button',{name:/Giao nhiệm vụ|Thử lại/}));
 await waitFor(()=>expect(writes).toHaveLength(2));
 expect(writes[0].requestId).toMatch(/^[a-f0-9-]{36}$/);
 expect(writes[1]).toEqual(writes[0]);
});

it('deletes the row class when viewing all classes',async()=>{
 const writes:string[]=[];
 vi.stubGlobal('confirm',()=>true);
 vi.stubGlobal('fetch',vi.fn(async(path:string,init?:RequestInit)=>{
  if(init?.method==='DELETE'){writes.push(path);return new Response(null,{status:204});}
  return Response.json({tasks:[{no:1,classId:'c',className:'4.A',items:[{topicId:'t1',chude:'Thử',test:'Bài 1',times:1,thr:0}]}]});
 }));
 render(<AssignmentsPage catalog={catalog}/>);
 await screen.findByRole('button',{name:'Xóa'});
 fireEvent.change(screen.getByLabelText('Lọc theo lớp giao bài'),{target:{value:''}});
 await screen.findByRole('button',{name:'Xóa'});
 fireEvent.click(screen.getByRole('button',{name:'Xóa'}));
 await waitFor(()=>expect(writes).toHaveLength(1));
 expect(writes[0]).toMatch(/assignments\/c\/\d{4}-\d{2}-\d{2}\/1$/);
});

it('scopes class pills to active grade and updates options when switching grade',async()=>{
 vi.stubGlobal('fetch',vi.fn(async()=>Response.json({tasks:[]})));
 render(<AssignmentsPage catalog={multiGradeCatalog}/>);
 await screen.findByText('Chưa có nhiệm vụ');
 fireEvent.click(screen.getByRole('button',{name:'Giao nhiệm vụ'}));
 const dialog=screen.getByRole('dialog');

 expect(within(dialog).getByLabelText('4.A')).toBeTruthy();
 expect(within(dialog).getByLabelText('4.B')).toBeTruthy();
 expect(within(dialog).queryByLabelText('5.A')).toBeNull();

 fireEvent.click(within(dialog).getByRole('button',{name:'Chọn cả khối'}));
 expect((within(dialog).getByLabelText('4.A') as HTMLInputElement).checked).toBe(true);
 expect((within(dialog).getByLabelText('4.B') as HTMLInputElement).checked).toBe(true);

 fireEvent.change(within(dialog).getByLabelText('Bộ đề'),{target:{value:'t4-1'}});
 fireEvent.click(within(dialog).getByRole('tab',{name:'Khối 5'}));

 expect(within(dialog).queryByLabelText('4.A')).toBeNull();
 expect((within(dialog).getByLabelText('5.A') as HTMLInputElement).checked).toBe(true);
 expect((within(dialog).getByLabelText('Bộ đề') as HTMLSelectElement).value).toBe('');
 expect(within(dialog).getByRole('option',{name:'Tin 5 — Bài 5.1'})).toBeTruthy();
});

it('applies quick presets across rows, inherits values on add, and disables duplicate topics',async()=>{
 vi.stubGlobal('fetch',vi.fn(async()=>Response.json({tasks:[]})));
 render(<AssignmentsPage catalog={multiGradeCatalog}/>);
 await screen.findByText('Chưa có nhiệm vụ');
 fireEvent.click(screen.getByRole('button',{name:'Giao nhiệm vụ'}));
 const dialog=screen.getByRole('dialog');

 fireEvent.change(within(dialog).getByLabelText('Bộ đề'),{target:{value:'t4-1'}});
 fireEvent.click(within(dialog).getByRole('button',{name:'2 lần · 800đ'}));
 expect((within(dialog).getByLabelText('Số lần') as HTMLInputElement).value).toBe('2');
 expect((within(dialog).getByLabelText('Điểm đạt') as HTMLInputElement).value).toBe('800');

 fireEvent.click(within(dialog).getByRole('button',{name:'Thêm bộ đề'}));
 expect((within(dialog).getByLabelText('Số lần 2') as HTMLInputElement).value).toBe('2');
 expect((within(dialog).getByLabelText('Điểm đạt 2') as HTMLInputElement).value).toBe('800');

 const secondSelect=within(dialog).getByLabelText('Bộ đề 2') as HTMLSelectElement;
 const dupOption=within(secondSelect).getByRole('option',{name:'Tin 4 — Bài 4.1'}) as HTMLOptionElement;
 expect(dupOption.disabled).toBe(true);

 fireEvent.click(within(dialog).getByRole('button',{name:'1 lần · 0đ'}));
 expect((within(dialog).getByLabelText('Số lần 1') as HTMLInputElement).value).toBe('1');
 expect((within(dialog).getByLabelText('Điểm đạt 1') as HTMLInputElement).value).toBe('0');
 expect((within(dialog).getByLabelText('Số lần 2') as HTMLInputElement).value).toBe('1');
 expect((within(dialog).getByLabelText('Điểm đạt 2') as HTMLInputElement).value).toBe('0');
});

it('allows opening the create dialog when viewing all classes',async()=>{
 vi.stubGlobal('fetch',vi.fn(async()=>Response.json({tasks:[]})));
 render(<AssignmentsPage catalog={multiGradeCatalog}/>);
 await screen.findByText('Chưa có nhiệm vụ');
 fireEvent.change(screen.getByLabelText('Lọc theo lớp giao bài'),{target:{value:''}});
 const createBtn=await screen.findByRole('button',{name:'Giao nhiệm vụ'}) as HTMLButtonElement;
 expect(createBtn.disabled).toBe(false);
 fireEvent.click(createBtn);
 expect(screen.getByRole('dialog')).toBeTruthy();
});

it('remembers selected class per account and falls back when a class is removed',async()=>{
 vi.stubGlobal('fetch',vi.fn(async()=>Response.json({tasks:[]})));
 const first=render(<AssignmentsPage catalog={multiGradeCatalog} storageKey="s1/gv-a"/>);
 await screen.findByText('Chưa có nhiệm vụ');
 fireEvent.change(screen.getByLabelText('Lọc theo lớp giao bài'),{target:{value:'c5a'}});
 first.unmount();

 const second=render(<AssignmentsPage catalog={multiGradeCatalog} storageKey="s1/gv-a"/>);
 await screen.findByText('Chưa có nhiệm vụ');
 expect((screen.getByLabelText('Lọc theo lớp giao bài') as HTMLSelectElement).value).toBe('c5a');
 second.unmount();

 const other=render(<AssignmentsPage catalog={multiGradeCatalog} storageKey="s1/gv-b"/>);
 await screen.findByText('Chưa có nhiệm vụ');
 expect((screen.getByLabelText('Lọc theo lớp giao bài') as HTMLSelectElement).value).toBe('c4a');
 other.unmount();

 const reduced={...multiGradeCatalog,classes:multiGradeCatalog.classes.filter((c:any)=>c.id!=='c5a')};
 render(<AssignmentsPage catalog={reduced} storageKey="s1/gv-a"/>);
 await screen.findByText('Chưa có nhiệm vụ');
 expect((screen.getByLabelText('Lọc theo lớp giao bài') as HTMLSelectElement).value).toBe('c4a');
});

it('auto-selects the class scheduled right now from timetable and lets teacher override manually',async()=>{
 vi.useFakeTimers({shouldAdvanceTime:true});
 // Monday 2026-10-12 07:45 Vietnam time = 00:45 UTC
 vi.setSystemTime(new Date('2026-10-12T00:45:00Z'));
 try{
  vi.stubGlobal('fetch',vi.fn(async(path:string)=>{
   if(path==='/api/teacher/timetable')return Response.json({versions:[{name:'HK1',from:'2026-09-01',cells:{'1':['5.A','','','','','','',''],'2':[],'3':[],'4':[],'5':[]}}]});
   if(path==='/api/teacher/period-times')return Response.json({times:['07h30-08h05','','','','','','','']});
   return Response.json({tasks:[]});
  }));
  render(<AssignmentsPage catalog={multiGradeCatalog}/>);
  await waitFor(()=>expect((screen.getByLabelText('Lọc theo lớp giao bài') as HTMLSelectElement).value).toBe('c5a'));
  expect(screen.getByText('Theo TKB')).toBeTruthy();

  fireEvent.change(screen.getByLabelText('Lọc theo lớp giao bài'),{target:{value:'c4b'}});
  expect((screen.getByLabelText('Lọc theo lớp giao bài') as HTMLSelectElement).value).toBe('c4b');
  expect(screen.queryByText('Theo TKB')).toBeNull();
 }finally{
  vi.useRealTimers();
 }
});

it('shows ready shared system and school topics in TaskDialog and hides other teachers private topics',async()=>{
 const sharedCatalog={
  actorId:'gv-1',
  classes:[{id:'c4a',name:'4.A',grade:4}],
  students:[],
  topics:[
   {id:'sys-1',grade:4,kind:'shared',effectiveScope:'system',ownerId:null,ready:true,questions:12,subject:'Chủ đề 1',title:'Test Hệ thống'},
   {id:'sch-1',grade:4,kind:'shared',effectiveScope:'school',ownerId:'admin-1',ready:true,questions:10,subject:'Chủ đề 2',title:'Test Trường'},
   {id:'oth-1',grade:4,kind:'teacher',effectiveScope:'private',ownerId:'gv-2',ready:true,questions:8,subject:'Chủ đề 3',title:'Test GV khác'},
  ],
 } as any;
 const writes:any[]=[];
 vi.stubGlobal('fetch',vi.fn(async(_path:string,init?:RequestInit)=>{
  if(init?.method==='PUT'){writes.push(JSON.parse(String(init.body)));return new Response(null,{status:204});}
  return Response.json({tasks:[]});
 }));
 render(<AssignmentsPage catalog={sharedCatalog}/>);
 await screen.findByText('Chưa có nhiệm vụ');
 fireEvent.click(screen.getByRole('button',{name:'Giao nhiệm vụ'}));
 const dialog=screen.getByRole('dialog');
 expect(within(dialog).getByRole('option',{name:'Chủ đề 1 — Test Hệ thống'})).toBeTruthy();
 expect(within(dialog).getByRole('option',{name:'Chủ đề 2 — Test Trường'})).toBeTruthy();
 expect(within(dialog).queryByRole('option',{name:'Chủ đề 3 — Test GV khác'})).toBeNull();

 fireEvent.change(within(dialog).getByLabelText('Bộ đề'),{target:{value:'sys-1'}});
 fireEvent.click(within(dialog).getByRole('button',{name:'Giao nhiệm vụ'}));
 await waitFor(()=>expect(writes).toHaveLength(1));
 expect(writes[0].items).toEqual([{topicId:'sys-1',times:3,thr:900}]);
});
