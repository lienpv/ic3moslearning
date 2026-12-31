// @vitest-environment jsdom
import React from 'react';
import {afterEach,it,expect,vi} from 'vitest';
import {render,screen,fireEvent,cleanup,waitFor} from '@testing-library/react';
import {MemoryRouter,useNavigate} from 'react-router-dom';
import {TeacherWorkspace} from './TeacherWorkspace';
vi.mock('./ExcelImportPanel',()=>({default:({scope,onImported}:{scope:string;onImported:()=>void})=><div role="dialog"><span>Import {scope}</span><button onClick={onImported}>Nhập xong</button></div>}));
const user={kind:'teacher' as const,id:'t1',schoolId:'s1',displayName:'Synthetic'};
const catalog={classes:[{id:'c1',name:'4.1',grade:4,note:'Lớp ghép',locked:true,students:1}],students:[{id:'s1',classId:'c1',externalId:'001',fullName:'Học sinh thử',birthDate:'2016-08-15',note:'Ghép 3'}],topics:[{id:'t1',externalId:'DE1',grade:4,subject:'Thiết bị',title:'Bàn phím',kind:'teacher',formId:'FORM_ID_12345',ready:false,questions:0}]};
const bankRoot='/api/teacher/question-bank';
function bankCatalog(value:any=catalog){const programs:any[]=[],subjects:any[]=[],tests:any[]=[];for(const topic of value.topics){const shared=topic.kind==='shared',pid='p-'+topic.kind+'-'+topic.grade,sid='s-'+pid+'-'+topic.subject;const access={ownerId:shared?null:user.id,scope:shared?'system':'private',scopeSchoolId:null,effectiveScope:shared?'system':'private',effectiveSchoolId:null,version:1,canEdit:!shared,canShare:false};if(!programs.some(p=>p.id===pid))programs.push({...access,id:pid,title:'IC3 GS6 Spark Level '+(topic.grade-2),grade:topic.grade});if(!subjects.some(p=>p.id===sid))subjects.push({...access,id:sid,programId:pid,title:topic.subject,grade:topic.grade});tests.push({...topic,...access,programId:pid,subjectId:sid,programTitle:programs.find(p=>p.id===pid).title});}return{programs,subjects,tests};}
afterEach(()=>{cleanup();localStorage.clear();vi.unstubAllGlobals();vi.clearAllMocks();});
it('puts each import in its own feature page and reuses catalog data when switching pages',async()=>{
 const fetch=vi.fn(async(path:string)=>Response.json(path===bankRoot?bankCatalog():catalog));vi.stubGlobal('fetch',fetch);
 render(<MemoryRouter initialEntries={['/giao-vien/lop-hoc']}><TeacherWorkspace user={user}/></MemoryRouter>);
 expect(await screen.findByText('4.1',{exact:true})).toBeTruthy();fireEvent.click(screen.getByRole('button',{name:'Import lớp học'}));expect(await screen.findByText('Import classes')).toBeTruthy();
 // The mock import remains mounted while a catalog refresh fails.
 fetch.mockRejectedValueOnce(Error('Synthetic unavailable'));fireEvent.click(screen.getByRole('button',{name:'Nhập xong'}));await screen.findByRole('alert');expect(screen.getByRole('dialog')).toBeTruthy();
});
it('shows contextual student/topic imports with search/filter computed on cached data',async()=>{const fetch=vi.fn(async(path:string)=>Response.json(path===bankRoot?bankCatalog():catalog));vi.stubGlobal('fetch',fetch);render(<MemoryRouter initialEntries={['/giao-vien/hoc-sinh']}><TeacherWorkspace user={user}/></MemoryRouter>);await screen.findByText('Học sinh thử');expect(screen.queryByText('Mã học sinh')).toBeNull();expect(screen.getByText('15/08/2016')).toBeTruthy();fireEvent.change(screen.getByLabelText('Tìm kiếm'),{target:{value:'không có'}});expect(screen.queryByText('Học sinh thử')).toBeNull();fireEvent.change(screen.getByLabelText('Tìm kiếm'),{target:{value:''}});fireEvent.click(screen.getByRole('button',{name:'NGÂN HÀNG ĐỀ'}));fireEvent.click(screen.getByRole('link',{name:'Bộ đề'}));await screen.findByText('Bàn phím');expect(screen.getByRole('button',{name:'Import bộ đề'})).toBeTruthy();expect(screen.getByText('Chờ dữ liệu Forms')).toBeTruthy();await waitFor(()=>expect(fetch.mock.calls.filter(c=>c[0]==='/api/teacher/catalog'||c[0]===bankRoot)).toHaveLength(2));});

it('opens assignment page with task defaults and ready-topic selection',async()=>{
 const assignmentCatalog={...catalog,topics:[{...catalog.topics[0],ready:true,questions:5}]};
 const fetch=vi.fn(async(input:string|URL|Request)=>{
  const url=typeof input==='string'?input:input instanceof URL?input.pathname:input.url;
  if(url.includes('/api/teacher/assignments'))return Response.json({tasks:[]});
  return Response.json(assignmentCatalog);
 });
 vi.stubGlobal('fetch',fetch);
 render(<MemoryRouter initialEntries={['/giao-vien/giao-bai']}><TeacherWorkspace user={user}/></MemoryRouter>);
 expect(await screen.findByText('Chưa có nhiệm vụ')).toBeTruthy();
 fireEvent.click(screen.getByRole('button',{name:'Giao nhiệm vụ'}));
 expect(await screen.findByRole('dialog')).toBeTruthy();
 expect(screen.getByRole('spinbutton',{name:'Số lần'})).toHaveProperty('value','3');
 expect(screen.getByRole('spinbutton',{name:'Điểm đạt'})).toHaveProperty('value','900');
 expect(screen.getByLabelText('Thiết bị — Bàn phím')).toBeTruthy();
});

it('shows result chips, local name filtering, and dashboard cards',async()=>{
 const fetch=vi.fn(async(input:string|URL|Request)=>{
  const url=typeof input==='string'?input:input instanceof URL?input.pathname:input.url;
  if(url.includes('/api/teacher/results/count'))return Response.json({count:2});
  if(url.includes('/api/teacher/reports'))return Response.json({classes:[{className:'4.1',students:[{fullName:'Nguyễn An',machine:'PC01',tasks:[1],at:'2026-12-17'}]}]});
  if(url.includes('/api/teacher/results'))return Response.json({rows:[{studentId:'s1',fullName:'Nguyễn An',className:'4.1',machine:'PC01',topic:{id:'t1',chude:'Thiết bị',test:'Bàn phím'},attempts:[{id:'a1',score:900,passed:true,at:'2026-12-17T01:00:00Z',taskNo:1},{id:'a2',score:700,passed:false,at:'2026-12-17T02:00:00Z',taskNo:1}]}]});
  if(url.includes('/api/teacher/dashboard/source'))return Response.json({classes:[{id:'c1',name:'4.1'}],topics:[{id:'t1',chude:'Thiết bị',test:'Bàn phím'}],attempts:[{day:'2026-12-17',score:900,passed:true,topicId:'t1',classId:'c1'}],revision:1});
  return Response.json(catalog);
 });
 vi.stubGlobal('fetch',fetch);
 const view=render(<MemoryRouter initialEntries={['/giao-vien/ket-qua']}><TeacherWorkspace user={user}/></MemoryRouter>);
 expect((await screen.findAllByText('Nguyễn An')).length).toBeGreaterThan(0);
 expect(screen.getAllByText('900').length).toBeGreaterThan(0);
 fireEvent.change(screen.getByLabelText('Tìm học sinh'),{target:{value:'không có'}});
 expect(screen.queryByText('Nguyễn An')).toBeNull();
 view.unmount();
 render(<MemoryRouter initialEntries={['/giao-vien/dashboard']}><TeacherWorkspace user={user}/></MemoryRouter>);
 expect((await screen.findAllByText('Bài nộp')).length).toBeGreaterThan(0);
 expect(screen.getByText('Điểm trung bình')).toBeTruthy();
});

it('opens stats page and saves the month headcount note',async()=>{
 const fetch=vi.fn(async(input:string|URL|Request,init?:RequestInit)=>{
  const url=typeof input==='string'?input:input instanceof URL?input.pathname:input.url;
  if(url.includes('/api/teacher/stats/teaching/source'))return Response.json({month:'2026-12',today:'2026-12-17',sessions:[{day:'2026-12-17',className:'4.1',slot:'S1',periods:2,makeUp:false}],versions:[],assume:false});
  if(url.includes('/api/teacher/stats/headcount/source'))return Response.json({month:'2026-12',classes:[{id:'c1',name:'4.1',students:[{periods:[{from:'2026-12-01',off:null}]}]}],notes:{c1:'Sĩ số đầu kì'}});
  if(url.includes('/api/teacher/stats/headcount-note'))return new Response(null,{status:204});
  return Response.json(catalog);
 });
 vi.stubGlobal('fetch',fetch);
 render(<MemoryRouter initialEntries={['/giao-vien/thong-ke']}><TeacherWorkspace user={user}/></MemoryRouter>);
 expect(await screen.findByText('Tháng 12/2026 — Tổng 2 tiết')).toBeTruthy();
 const note=await screen.findByLabelText('Ghi chú 4.1');
 fireEvent.change(note,{target:{value:'Ghi chú mới'}});
 fireEvent.click(screen.getByRole('button',{name:'Lưu ghi chú'}));
 await waitFor(()=>expect(fetch).toHaveBeenCalledWith('/api/teacher/stats/headcount-note',expect.objectContaining({method:'PUT'})));
});

it('provides topic editing actions while keeping shared topics read-only',async()=>{const value={...catalog,topics:[{...catalog.topics[0],id:'shared',title:'Đề chung',kind:'shared'},catalog.topics[0]]};vi.stubGlobal('fetch',vi.fn(async(path:string)=>Response.json(path===bankRoot?bankCatalog(value):value)));render(<MemoryRouter initialEntries={['/giao-vien/bo-de']}><TeacherWorkspace user={user}/></MemoryRouter>);await screen.findByText('Đề chung');expect(screen.getByRole('button',{name:'Thêm bộ đề'})).toBeTruthy();expect(screen.getByRole('link',{name:'Xem câu hỏi'})).toHaveProperty('href',expect.stringContaining('/bo-de/shared'));expect(screen.getByRole('link',{name:'Soạn câu hỏi'})).toBeTruthy();expect(screen.getAllByRole('button',{name:'Sửa'})).toHaveLength(1);expect(screen.getAllByRole('button',{name:'Xóa'})).toHaveLength(1);expect(screen.getByRole('button',{name:'Import bộ đề'})).toBeTruthy();});

it('creates a topic and opens its editor after the acknowledged catalog refresh',async()=>{let created=false;const calls:any[]=[];vi.stubGlobal('fetch',vi.fn(async(path:string,init?:RequestInit)=>{calls.push({path,init});if(path===bankRoot+'/tests'&&init?.method==='POST'){created=true;return Response.json({id:'gv1'},{status:201});}if(path==='/api/teacher/topics/gv1/questions')return Response.json({version:1,questions:[]});const value={...catalog,topics:created?[...catalog.topics,{...catalog.topics[0],id:'gv1',title:'Đề mới',questions:0}]:catalog.topics};return Response.json(path===bankRoot?bankCatalog(value):value);}));render(<MemoryRouter initialEntries={['/giao-vien/bo-de']}><TeacherWorkspace user={user}/></MemoryRouter>);fireEvent.click(await screen.findByRole('button',{name:'Thêm bộ đề'}));await screen.findByLabelText('Tên bộ đề');fireEvent.change(screen.getByLabelText('Tên bộ đề'),{target:{value:'Đề mới'}});fireEvent.click(screen.getByRole('button',{name:'Lưu'}));await screen.findByText('Bộ đề chưa có câu hỏi.');expect(calls.some(call=>call.path==='/api/teacher/topics/gv1/questions')).toBe(true);expect(screen.queryByRole('dialog')).toBeNull();});

it('clears private catalog data immediately when the teacher owner changes',async()=>{let calls=0;vi.stubGlobal('fetch',vi.fn(async(path:string)=>{if(path==='/api/teacher/schools')return Response.json({canManage:false,currentSchoolId:'s1',schools:[]});if(path==='/api/teacher/timetable')return Response.json({versions:[]});if(path==='/api/teacher/period-times')return Response.json({times:Array(8).fill('')});if(calls++===0)return Response.json(catalog);throw Error('Second teacher unavailable');}));const view=render(<MemoryRouter initialEntries={['/giao-vien/hoc-sinh']}><TeacherWorkspace user={user}/></MemoryRouter>);await screen.findByText('Học sinh thử');view.rerender(<MemoryRouter initialEntries={['/giao-vien/hoc-sinh']}><TeacherWorkspace user={{...user,id:'other',displayName:'Other'}}/></MemoryRouter>);expect(screen.queryByText('Học sinh thử')).toBeNull();await screen.findByRole('alert');expect(calls).toBe(2);});
it('closes the pending topic dialog when browser Back changes the teacher page',async()=>{let back!:(to:number)=>void;function Probe(){back=useNavigate();return null;}vi.stubGlobal('fetch',vi.fn(async(path:string)=>Response.json(path===bankRoot?bankCatalog():catalog)));render(<MemoryRouter initialEntries={['/giao-vien/lop-hoc','/giao-vien/bo-de']}initialIndex={1}><Probe/><TeacherWorkspace user={user}/></MemoryRouter>);fireEvent.click(await screen.findByRole('button',{name:'Thêm bộ đề'}));await screen.findByRole('dialog');await import('@testing-library/react').then(({act})=>act(async()=>back(-1)));expect(screen.queryByRole('dialog')).toBeNull();expect(await screen.findByText('4.1',{exact:true})).toBeTruthy();});

it('labels an empty manual topic independently of the Google Forms import state',async()=>{const value={...catalog,topics:[{...catalog.topics[0],formId:null}]};vi.stubGlobal('fetch',vi.fn(async(path:string)=>Response.json(path===bankRoot?bankCatalog(value):value)));render(<MemoryRouter initialEntries={['/giao-vien/bo-de']}><TeacherWorkspace user={user}/></MemoryRouter>);expect(await screen.findByText('Chưa có câu hỏi')).toBeTruthy();expect(screen.queryByText('Chờ dữ liệu Forms')).toBeNull();expect(screen.getByRole('button',{name:'Sửa'})).toBeTruthy();expect(screen.queryByRole('button',{name:'Đổi tên chủ đề'})).toBeNull();});

it('keeps unfinished menu destinations empty instead of showing the quiz catalog',async()=>{const fetch=vi.fn(async()=>Response.json(catalog));vi.stubGlobal('fetch',fetch);render(<MemoryRouter initialEntries={['/giao-vien/lich-hoc-bu']}><TeacherWorkspace user={user}/></MemoryRouter>);expect(screen.getByRole('heading',{name:'Lịch học bù'})).toBeTruthy();await waitFor(()=>expect((fetch.mock.calls as any[][]).filter(c=>c[0]==='/api/teacher/catalog')).toHaveLength(1));expect(screen.queryByRole('table')).toBeNull();expect(screen.queryByText('Bàn phím')).toBeNull();});
it('opens the Permissions page from the system menu',async()=>{vi.stubGlobal('fetch',vi.fn(async()=>Response.json(catalog)));render(<MemoryRouter initialEntries={['/giao-vien/phan-quyen']}><TeacherWorkspace user={user}/></MemoryRouter>);expect(screen.getByRole('heading',{name:'Phân quyền'})).toBeTruthy();expect(await screen.findByText(/chỉ dành cho Quản trị \(Admin\)/)).toBeTruthy();});
it('opens the Teachers page from the catalog menu',async()=>{vi.stubGlobal('fetch',vi.fn(async()=>Response.json(catalog)));render(<MemoryRouter initialEntries={['/giao-vien/giao-vien']}><TeacherWorkspace user={user}/></MemoryRouter>);expect(screen.getByRole('heading',{name:'Giáo viên'})).toBeTruthy();expect(await screen.findByText(/chưa được cấp quyền quản lý danh sách giáo viên/)).toBeTruthy();});
it('opens the Student Login page from the system menu',async()=>{vi.stubGlobal('fetch',vi.fn(async(path:string)=>path==='/api/teacher/schools'?Response.json({canManage:false,currentSchoolId:'s1',schools:[]}):Response.json(catalog)));render(<MemoryRouter initialEntries={['/giao-vien/dang-nhap']}><TeacherWorkspace user={user}/></MemoryRouter>);expect(screen.getByRole('heading',{name:'Đăng nhập'})).toBeTruthy();expect(await screen.findByText('Áp dụng cả trường')).toBeTruthy();});
it('blocks non-admin teacher from Database reset page',async()=>{vi.stubGlobal('fetch',vi.fn(async()=>Response.json(catalog)));render(<MemoryRouter initialEntries={['/giao-vien/co-so-du-lieu']}><TeacherWorkspace user={user}/></MemoryRouter>);expect(screen.getByRole('heading',{name:'Cơ sở dữ liệu'})).toBeTruthy();expect(await screen.findByText(/chỉ dành cho Quản trị \(Admin\)/)).toBeTruthy();});
it('opens the Schools/Centers page from the catalog menu',async()=>{vi.stubGlobal('fetch',vi.fn(async(path:string)=>path==='/api/teacher/schools'?Response.json({canManage:false,currentSchoolId:'s1',schools:[{id:'s1',name:'Trường Demo',code:'TD',address:'',phone:'',note:'',aiEnabled:false,examEnabled:false,teachers:1,classes:1,students:1,createdAt:'2026-12-01T00:00:00Z'}]}):Response.json(catalog)));render(<MemoryRouter initialEntries={['/giao-vien/truong-trung-tam']}><TeacherWorkspace user={user}/></MemoryRouter>);expect(screen.getByRole('heading',{name:'Trường/Trung tâm'})).toBeTruthy();await screen.findByText('Trường Demo');});

it('opens the existing exam and AI settings independently without writing configuration',async()=>{
 const fetch=vi.fn(async(path:string,_init?:RequestInit)=>Response.json(path.includes('/api/teacher/exam')?{on:false,maxViolations:3,lockMinutes:5,action:'redo',fullscreen:false,aiEnabledBeforeExam:null,updatedAt:null}:path.includes('/settings')?{school:{pin:true,exam:false,ai:true},classes:[]}:catalog));vi.stubGlobal('fetch',fetch);
 render(<MemoryRouter initialEntries={['/giao-vien/che-do-thi']}><TeacherWorkspace user={user}/></MemoryRouter>);
 expect(await screen.findByRole('switch',{name:'Chế độ thi'})).toBeTruthy();expect(screen.getByLabelText('Phạm vi')).toBeTruthy();expect(screen.queryByRole('switch',{name:'Trợ giúp với AI'})).toBeNull();
 fireEvent.click(screen.getByRole('link',{name:'AI & Tích hợp'}));
 expect(await screen.findByRole('switch',{name:'Trợ giúp với AI'})).toBeTruthy();expect(screen.queryByRole('switch',{name:'Chế độ thi'})).toBeNull();
 expect(fetch.mock.calls.every(call=>call.length===1||!call[1]?.method||call[1]?.method==='GET')).toBe(true);
});

it('removes the obsolete PIN switch from general configuration',async()=>{
 vi.stubGlobal('fetch',vi.fn(async(path:string)=>Response.json(path.includes('/settings')?{school:{exam:false,ai:true},classes:[]}:catalog)));
 render(<MemoryRouter initialEntries={['/giao-vien/cau-hinh']}><TeacherWorkspace user={user}/></MemoryRouter>);
 await screen.findByRole('switch',{name:'Chế độ thi'});expect(screen.queryByRole('switch',{name:'Yêu cầu học sinh nhập mã PIN'})).toBeNull();expect(screen.getAllByRole('switch')).toHaveLength(2);
});
it('sorts classes naturally in Exam and AI settings dropdown and quick chips',async()=>{
 const unsortedSettings={
  school:{exam:false,ai:true},
  classes:[
   {id:'c4-10',name:'4.10',preferences:{exam:false,ai:true},effective:{exam:false,ai:true}},
   {id:'c3-10',name:'3.10',preferences:{exam:false,ai:true},effective:{exam:false,ai:true}},
   {id:'c4-2',name:'4.2',preferences:{exam:true,ai:false},effective:{exam:true,ai:false}},
   {id:'c3-2',name:'3.2',preferences:{exam:false,ai:true},effective:{exam:false,ai:true}},
  ]
 };
 vi.stubGlobal('fetch',vi.fn(async(path:string)=>Response.json(path.includes('/api/teacher/exam')?{on:false,maxViolations:3,lockMinutes:5,action:'redo',fullscreen:false,aiEnabledBeforeExam:null,updatedAt:null}:path.includes('/settings')?unsortedSettings:catalog)));
 render(<MemoryRouter initialEntries={['/giao-vien/che-do-thi']}><TeacherWorkspace user={user}/></MemoryRouter>);
 const select=await screen.findByLabelText('Phạm vi');
 const options=Array.from(select.querySelectorAll('option')).map(o=>o.textContent?.trim());
 expect(options).toEqual(['Toàn trường','3.2','3.10','4.2','4.10']);
 const chips=Array.from(screen.getByLabelText('Chọn nhanh lớp học').querySelectorAll('button')).map(b=>b.textContent?.trim());
 expect(chips).toEqual(['Toàn trường','3.2','3.10','4.2','4.10']);
});
it('clears cached workspace data when the same account changes role',async()=>{let reads=0;vi.stubGlobal('fetch',vi.fn(async()=>{if(reads++===0)return Response.json(catalog);throw Error('Role refresh unavailable');}));const ui=render(<MemoryRouter initialEntries={['/giao-vien/hoc-sinh']}><TeacherWorkspace user={{...user,role:'admin'}}/></MemoryRouter>);await screen.findByText('Học sinh thử');ui.rerender(<MemoryRouter initialEntries={['/giao-vien/hoc-sinh']}><TeacherWorkspace user={{...user,role:'teacher'}}/></MemoryRouter>);expect(screen.queryByText('Học sinh thử')).toBeNull();await screen.findByRole('alert');});

it('shows read-only login mode column and keeps delete-only bulk action on classes',async()=>{
 const multiCatalog={...catalog,classes:[{id:'c1',name:'4.1',grade:4,note:'',locked:true,loginMode:'attendance',students:1},{id:'c2',name:'4.2',grade:4,note:'',locked:false,loginMode:'pin',students:2},{id:'c3',name:'4.3',grade:4,note:'',locked:false,loginMode:'free',students:3}]};
 vi.stubGlobal('fetch',vi.fn(async(path:string)=>{
  if(path==='/api/teacher/schools')return Response.json({canManage:false,currentSchoolId:'s1',schools:[]});
  return Response.json(multiCatalog);
 }));
 render(<MemoryRouter initialEntries={['/giao-vien/lop-hoc']}><TeacherWorkspace user={user}/></MemoryRouter>);
 await screen.findByText('Chế độ đăng nhập');
 expect(screen.getByText('Theo Điểm danh')).toBeTruthy();
 expect(screen.getByText('Theo mã PIN')).toBeTruthy();
 expect(screen.getByText('Tự do')).toBeTruthy();
 fireEvent.click(screen.getByLabelText('Chọn tất cả lớp'));
 fireEvent.click(screen.getByRole('button',{name:'Thao tác hàng loạt (3)'}));
 expect(await screen.findByRole('menuitem',{name:'Xóa lớp (3)'})).toBeTruthy();
 expect(screen.queryByRole('menuitem',{name:/Khóa theo PIN/})).toBeNull();
 expect(screen.queryByRole('menuitem',{name:/Khóa theo Điểm danh/})).toBeNull();
});

it('supports bulk PIN reset for selected students from dropdown',async()=>{
 const calls:{path:string;method?:string}[]=[];
 const multiCatalog={...catalog,students:[{id:'s1',classId:'c1',externalId:'001',fullName:'Học sinh A',note:''},{id:'s2',classId:'c1',externalId:'002',fullName:'Học sinh B',note:''}]};
 vi.stubGlobal('fetch',vi.fn(async(path:string,init?:RequestInit)=>{
  if(init?.method==='POST'&&path.endsWith('/pin/reset')){
   calls.push({path,method:init.method});
   return Response.json({id:path.includes('s1')?'s1':'s2',pin:path.includes('s1')?'1234':'5678'});
  }
  if(path==='/api/teacher/schools')return Response.json({canManage:false,currentSchoolId:'s1',schools:[]});
  return Response.json(multiCatalog);
 }));
 render(<MemoryRouter initialEntries={['/giao-vien/hoc-sinh']}><TeacherWorkspace user={user}/></MemoryRouter>);
 await screen.findByText('Học sinh A');
 fireEvent.click(screen.getByLabelText('Chọn tất cả học sinh'));
 fireEvent.click(screen.getByRole('button',{name:'Thao tác hàng loạt (2)'}));
 fireEvent.click(await screen.findByRole('menuitem',{name:'Đặt lại PIN (2)'}));
 fireEvent.click(await screen.findByRole('button',{name:'Xác nhận đặt lại PIN (2)'}));
 await waitFor(()=>expect(calls).toHaveLength(2));
 expect(await screen.findByText('1234')).toBeTruthy();
 expect(screen.getByText('5678')).toBeTruthy();
 expect(screen.getByRole('button',{name:'Tải PIN Excel'})).toBeTruthy();
});

it('supports setting one shared custom PIN for selected students and from class management',async()=>{
 const calls:{path:string;body:Record<string,unknown>}[]=[];
 const multiCatalog={
  classes:[
   {id:'c1',name:'4.1',grade:4,note:'',locked:false,students:2},
   {id:'c2',name:'4.2',grade:4,note:'',locked:false,students:1},
  ],
  students:[
   {id:'s1',classId:'c1',externalId:'001',fullName:'Học sinh A',note:''},
   {id:'s2',classId:'c1',externalId:'002',fullName:'Học sinh B',note:''},
   {id:'s3',classId:'c2',externalId:'003',fullName:'Học sinh C',note:''},
  ],
  topics:[],
 };
 vi.stubGlobal('fetch',vi.fn(async(path:string,init?:RequestInit)=>{
  if(init?.method==='POST'&&path.endsWith('/pin/reset')){
   const body=JSON.parse(String(init.body||'{}'));
   calls.push({path,body});
   return Response.json({id:path.split('/')[4],pin:body.pin});
  }
  if(path==='/api/teacher/schools')return Response.json({canManage:false,currentSchoolId:'s1',schools:[]});
  return Response.json(multiCatalog);
 }));

 const classView=render(<MemoryRouter initialEntries={['/giao-vien/lop-hoc']}><TeacherWorkspace user={user}/></MemoryRouter>);
 await screen.findByText('4.1');
 fireEvent.click(screen.getByRole('button',{name:'Đặt lại PIN cho lớp 4.1'}));
 fireEvent.click(await screen.findByRole('radio',{name:/Thiết lập mã PIN chung/}));
 fireEvent.change(screen.getByLabelText('Mã PIN chung 4 số'),{target:{value:'2580'}});
 fireEvent.click(screen.getByRole('button',{name:'Xác nhận đặt lại PIN (2 HS)'}));
 await waitFor(()=>expect(calls).toHaveLength(2));
 expect(calls.every(c=>c.body.pin==='2580')).toBe(true);
 expect(await screen.findByText(/Mã PIN chung đã áp dụng cho/)).toBeTruthy();
 fireEvent.click(screen.getByRole('button',{name:'Đóng'}));
 classView.unmount();

 calls.length=0;
 render(<MemoryRouter initialEntries={['/giao-vien/lop-hoc']}><TeacherWorkspace user={user}/></MemoryRouter>);
 await screen.findByText('4.1');
 fireEvent.click(screen.getByLabelText('Chọn tất cả lớp'));
 fireEvent.click(screen.getByRole('button',{name:'Thao tác hàng loạt (2)'}));
 fireEvent.click(await screen.findByRole('menuitem',{name:'Đặt lại PIN (2 lớp · 3 HS)'}));
 fireEvent.click(await screen.findByRole('radio',{name:/Thiết lập mã PIN chung/}));
 fireEvent.change(screen.getByLabelText('Mã PIN chung 4 số'),{target:{value:'1357'}});
 fireEvent.click(screen.getByRole('button',{name:'Xác nhận đặt lại PIN (3 HS)'}));
 await waitFor(()=>expect(calls).toHaveLength(3));
 expect(calls.every(c=>c.body.pin==='1357')).toBe(true);
});

it('sorts classes naturally and students by Vietnamese given name in catalog tables',async()=>{
 const unsortedCatalog={
  classes:[
   {id:'c4-10',name:'4.10',grade:4,note:'',locked:true,students:0},
   {id:'c4-2',name:'4.2',grade:4,note:'',locked:true,students:2},
  ],
  students:[
   {id:'s1',classId:'c4-2',externalId:'1',fullName:'Trần Minh Dũng',note:''},
   {id:'s2',classId:'c4-2',externalId:'2',fullName:'Nguyễn Văn An',note:'Ghép 3'},
   {id:'s3',classId:'c4-10',externalId:'3',fullName:'Lê Thị Bình',note:''},
  ],
  topics:[],
 };
 vi.stubGlobal('fetch',vi.fn(async(path:string)=>path==='/api/teacher/schools'?Response.json({canManage:false,currentSchoolId:'s1',schools:[]}):Response.json(unsortedCatalog)));
 const view=render(<MemoryRouter initialEntries={['/giao-vien/lop-hoc']}><TeacherWorkspace user={user}/></MemoryRouter>);
 await screen.findByText('4.2');
 const classLinks=Array.from(view.container.querySelectorAll('tbody .class-badge')).map(el=>el.textContent?.trim());
 expect(classLinks).toEqual(['4.2','4.10']);
 view.unmount();

 const studentView=render(<MemoryRouter initialEntries={['/giao-vien/hoc-sinh']}><TeacherWorkspace user={user}/></MemoryRouter>);
 await screen.findByText('Nguyễn Văn An');
 const studentNames=Array.from(studentView.container.querySelectorAll('tbody tr td:nth-child(3) b')).map(el=>el.textContent?.trim());
 expect(studentNames).toEqual(['Nguyễn Văn An','Trần Minh Dũng','Lê Thị Bình']);
});
