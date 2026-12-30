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
 expect((within(dialog).getByLabelText('Điểm đạt Bài 1') as HTMLInputElement).value).toBe('0');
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
 fireEvent.click(within(dialog).getByLabelText('Thử — Bài 1'));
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

it('scopes class pills to active grade and updates topic checklist when switching grade',async()=>{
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

 fireEvent.click(within(dialog).getByLabelText('Tin 4 — Bài 4.1'));
 fireEvent.click(within(dialog).getByRole('tab',{name:'Khối 5'}));

 expect(within(dialog).queryByLabelText('4.A')).toBeNull();
 expect((within(dialog).getByLabelText('5.A') as HTMLInputElement).checked).toBe(true);
 expect(within(dialog).queryByLabelText('Tin 4 — Bài 4.1')).toBeNull();
 expect(within(dialog).getByLabelText('Tin 5 — Bài 5.1')).toBeTruthy();
});

it('checks an entire subject group at once and applies quick presets to selected and new items',async()=>{
 vi.stubGlobal('fetch',vi.fn(async()=>Response.json({tasks:[]})));
 render(<AssignmentsPage catalog={multiGradeCatalog}/>);
 await screen.findByText('Chưa có nhiệm vụ');
 fireEvent.click(screen.getByRole('button',{name:'Giao nhiệm vụ'}));
 const dialog=screen.getByRole('dialog');

 fireEvent.click(within(dialog).getByLabelText('Chọn chủ đề Tin 4'));
 expect((within(dialog).getByLabelText('Tin 4 — Bài 4.1') as HTMLInputElement).checked).toBe(true);
 expect((within(dialog).getByLabelText('Tin 4 — Bài 4.2') as HTMLInputElement).checked).toBe(true);

 fireEvent.click(within(dialog).getByRole('button',{name:'2 lần · 800đ'}));
 expect((within(dialog).getByRole('spinbutton',{name:'Số lần'}) as HTMLInputElement).value).toBe('2');
 expect((within(dialog).getByRole('spinbutton',{name:'Điểm đạt'}) as HTMLInputElement).value).toBe('800');
 expect((within(dialog).getByLabelText('Số lần Bài 4.1') as HTMLInputElement).value).toBe('2');
 expect((within(dialog).getByLabelText('Điểm đạt Bài 4.2') as HTMLInputElement).value).toBe('800');

 fireEvent.click(within(dialog).getByLabelText('Tin 4 — Bài 4.2'));
 expect((within(dialog).getByLabelText('Tin 4 — Bài 4.2') as HTMLInputElement).checked).toBe(false);
 fireEvent.click(within(dialog).getByLabelText('Tin 4 — Bài 4.2'));
 expect((within(dialog).getByLabelText('Số lần Bài 4.2') as HTMLInputElement).value).toBe('2');
 expect((within(dialog).getByLabelText('Điểm đạt Bài 4.2') as HTMLInputElement).value).toBe('800');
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
 expect(within(dialog).getByLabelText('Chủ đề 1 — Test Hệ thống')).toBeTruthy();
 expect(within(dialog).getByLabelText('Chủ đề 2 — Test Trường')).toBeTruthy();
 expect(within(dialog).queryByLabelText('Chủ đề 3 — Test GV khác')).toBeNull();

 fireEvent.click(within(dialog).getByLabelText('Chủ đề 1 — Test Hệ thống'));
 fireEvent.click(within(dialog).getByRole('button',{name:'Giao nhiệm vụ'}));
 await waitFor(()=>expect(writes).toHaveLength(1));
 expect(writes[0].items).toEqual([{topicId:'sys-1',times:3,thr:900}]);
});

it('applies common Số lần and Điểm đạt to ticked items when clicking Áp dụng cho các test đã tick',async()=>{
 const writes:any[]=[];
 vi.stubGlobal('fetch',vi.fn(async(_path:string,init?:RequestInit)=>{
  if(init?.method==='PUT'){writes.push(JSON.parse(String(init.body)));return new Response(null,{status:204});}
  return Response.json({tasks:[{no:1,items:[{topicId:'t1',chude:'Thử',test:'Bài 1',times:3,thr:900},{topicId:'t2',chude:'Thử',test:'Bài 2',times:3,thr:900}]}]});
 }));
 render(<AssignmentsPage catalog={catalog}/>);
 fireEvent.click(await screen.findByRole('button',{name:'Sửa'}));
 const dialog=screen.getByRole('dialog');
 fireEvent.change(within(dialog).getByRole('spinbutton',{name:'Số lần'}),{target:{value:'2'}});
 fireEvent.change(within(dialog).getByRole('spinbutton',{name:'Điểm đạt'}),{target:{value:'850'}});
 expect((within(dialog).getByLabelText('Số lần Bài 1') as HTMLInputElement).value).toBe('3');
 fireEvent.click(within(dialog).getByRole('button',{name:'Áp dụng cho các test đã tick'}));
 expect((within(dialog).getByLabelText('Số lần Bài 1') as HTMLInputElement).value).toBe('2');
 expect((within(dialog).getByLabelText('Số lần Bài 2') as HTMLInputElement).value).toBe('2');
 expect((within(dialog).getByLabelText('Điểm đạt Bài 1') as HTMLInputElement).value).toBe('850');
 expect((within(dialog).getByLabelText('Điểm đạt Bài 2') as HTMLInputElement).value).toBe('850');
 fireEvent.click(within(dialog).getByRole('button',{name:'Lưu thay đổi'}));
 await waitFor(()=>expect(writes).toHaveLength(1));
 expect(writes[0].items).toEqual([{topicId:'t1',times:2,thr:850},{topicId:'t2',times:2,thr:850}]);
});

it('expands collapsed subjects and lets teacher assign an individual test with custom values',async()=>{
 const manySubjectsCatalog={
  classes:[{id:'c4a',name:'4.A',grade:4}],
  students:[],
  topics:[
   {id:'s1t1',grade:4,kind:'shared',ready:true,questions:10,subject:'Chủ đề 1',title:'Test 1'},
   {id:'s2t1',grade:4,kind:'shared',ready:true,questions:10,subject:'Chủ đề 2',title:'Test 2A'},
   {id:'s3t1',grade:4,kind:'shared',ready:true,questions:10,subject:'Chủ đề 3',title:'Test 3A'},
  ],
 } as any;
 const writes:any[]=[];
 vi.stubGlobal('fetch',vi.fn(async(_path:string,init?:RequestInit)=>{
  if(init?.method==='PUT'){writes.push(JSON.parse(String(init.body)));return new Response(null,{status:204});}
  return Response.json({tasks:[]});
 }));
 render(<AssignmentsPage catalog={manySubjectsCatalog}/>);
 await screen.findByText('Chưa có nhiệm vụ');
 fireEvent.click(screen.getByRole('button',{name:'Giao nhiệm vụ'}));
 const dialog=screen.getByRole('dialog');

 expect(within(dialog).getByLabelText('Chủ đề 1 — Test 1')).toBeTruthy();
 expect(within(dialog).queryByLabelText('Chủ đề 2 — Test 2A')).toBeNull();
 fireEvent.click(within(dialog).getByRole('button',{name:'Mở rộng Chủ đề 2'}));
 const test2=within(dialog).getByLabelText('Chủ đề 2 — Test 2A');
 expect((within(dialog).getByLabelText('Số lần Test 2A') as HTMLInputElement).disabled).toBe(true);
 fireEvent.click(test2);
 expect((within(dialog).getByLabelText('Số lần Test 2A') as HTMLInputElement).disabled).toBe(false);
 fireEvent.change(within(dialog).getByLabelText('Số lần Test 2A'),{target:{value:'4'}});
 fireEvent.change(within(dialog).getByLabelText('Điểm đạt Test 2A'),{target:{value:'750'}});
 fireEvent.click(within(dialog).getByRole('button',{name:'Giao nhiệm vụ'}));
 await waitFor(()=>expect(writes).toHaveLength(1));
 expect(writes[0].items).toEqual([{topicId:'s2t1',times:4,thr:750}]);
});

it('validates cleared inline Số lần input and saves new value once entered',async()=>{
 const writes:any[]=[];
 vi.stubGlobal('fetch',vi.fn(async(_path:string,init?:RequestInit)=>{
  if(init?.method==='PUT'){writes.push(JSON.parse(String(init.body)));return new Response(null,{status:204});}
  return Response.json({tasks:[{no:1,items:[{topicId:'t1',chude:'Thử',test:'Bài 1',times:3,thr:900}]}]});
 }));
 render(<AssignmentsPage catalog={catalog}/>);
 fireEvent.click(await screen.findByRole('button',{name:'Sửa'}));
 const dialog=screen.getByRole('dialog');
 const inline=within(dialog).getByLabelText('Số lần Bài 1') as HTMLInputElement;
 fireEvent.change(inline,{target:{value:''}});
 expect(inline.value).toBe('');
 fireEvent.click(within(dialog).getByRole('button',{name:'Lưu thay đổi'}));
 expect(await within(dialog).findByRole('alert')).toHaveProperty('textContent','Số lần phải từ 1 đến 20 và điểm đạt từ 0 đến 1000.');
 expect(writes).toHaveLength(0);

 fireEvent.change(inline,{target:{value:'5'}});
 fireEvent.click(within(dialog).getByRole('button',{name:'Lưu thay đổi'}));
 await waitFor(()=>expect(writes).toHaveLength(1));
 expect(writes[0].items).toEqual([{topicId:'t1',times:5,thr:900}]);
});

it('sorts classes naturally and pins Áp dụng cho lớp outside the scrolling dialog body',async()=>{
 const unsortedCatalog={
  classes:[
   {id:'c4-10',name:'4.10',grade:4},
   {id:'c4-2',name:'4.2',grade:4},
   {id:'c4-9',name:'4.9',grade:4},
   {id:'c4-1',name:'4.1',grade:4},
  ],
  topics:[{id:'t1',grade:4,kind:'teacher',ready:true,questions:1,subject:'Thử',title:'Bài 1'}],
  students:[],
 } as any;
 vi.stubGlobal('fetch',vi.fn(async()=>Response.json({tasks:[]})));
 render(<AssignmentsPage catalog={unsortedCatalog}/>);
 await screen.findByText('Chưa có nhiệm vụ');
 fireEvent.click(screen.getByRole('button',{name:'Giao nhiệm vụ'}));
 const dialog=screen.getByRole('dialog');
 const body=dialog.querySelector('.task-dialog-body')!;
 const classesSection=within(dialog).getByRole('region',{name:'Lớp áp dụng'});
 expect(body.contains(classesSection)).toBe(false);
 expect(dialog.contains(classesSection)).toBe(true);
 const labels=Array.from(classesSection.querySelectorAll('.task-class-pill span')).map(el=>el.textContent?.trim());
 expect(labels).toEqual(['4.1','4.2','4.9','4.10']);
});

it('auto-selects an upcoming class and matching school within 15 minutes before period start',async()=>{
 vi.useFakeTimers({shouldAdvanceTime:true});
 vi.setSystemTime(new Date('2026-10-12T00:25:00Z')); // Monday 07:25 UTC+7 (5 min before 07h30)
 try{
  const multiSchoolCatalog={
   classes:[
    {id:'c-s1',name:'4.1',grade:4,schoolId:'s1',schoolName:'Trường A'},
    {id:'c-s2',name:'4.2',grade:4,schoolId:'s2',schoolName:'Trường B'},
   ],
   topics:[{id:'t1',grade:4,kind:'teacher',ready:true,questions:1,subject:'Thử',title:'Bài 1'}],
   students:[],
  } as any;
  const schools=[
   {id:'s1',name:'Trường A',code:'TA',address:'',phone:'',note:'',aiEnabled:false,examEnabled:false,teachers:1,classes:1,students:0,createdAt:''},
   {id:'s2',name:'Trường B',code:'TB',address:'',phone:'',note:'',aiEnabled:false,examEnabled:false,teachers:1,classes:1,students:0,createdAt:''},
  ];
  vi.stubGlobal('fetch',vi.fn(async(path:string)=>{
   if(path==='/api/teacher/timetable')return Response.json({versions:[{name:'HK1',from:'2026-09-01',cells:{'1':['4.2','','','','','','',''],'2':[],'3':[],'4':[],'5':[]}}]});
   if(path==='/api/teacher/period-times')return Response.json({times:['07h30-08h05','','','','','','','']});
   return Response.json({tasks:[]});
  }));
  render(<AssignmentsPage catalog={multiSchoolCatalog} schools={schools}/>);
  await waitFor(()=>{
   expect((screen.getByLabelText('Lọc theo trường giao bài') as HTMLSelectElement).value).toBe('s2');
   expect((screen.getByLabelText('Lọc theo lớp giao bài') as HTMLSelectElement).value).toBe('c-s2');
  });
  expect(screen.getAllByText('Theo TKB').length).toBeGreaterThan(0);
 }finally{
  vi.useRealTimers();
 }
});
