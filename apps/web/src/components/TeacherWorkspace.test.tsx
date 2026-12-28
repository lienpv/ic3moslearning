// @vitest-environment jsdom
import React from 'react';
import {afterEach,it,expect,vi} from 'vitest';
import {render,screen,fireEvent,cleanup,waitFor} from '@testing-library/react';
import {MemoryRouter} from 'react-router-dom';
import {TeacherWorkspace} from './TeacherWorkspace';
vi.mock('./ExcelImportPanel',()=>({default:({scope,onImported}:{scope:string;onImported:()=>void})=><div role="dialog"><span>Import {scope}</span><button onClick={onImported}>Nhập xong</button></div>}));
const user={kind:'teacher' as const,id:'t1',schoolId:'s1',displayName:'Synthetic'};
const catalog={classes:[{id:'c1',name:'4.1',grade:4,note:'Lớp ghép',locked:true,students:1}],students:[{id:'s1',classId:'c1',externalId:'001',fullName:'Học sinh thử',note:'Ghép 3'}],topics:[{id:'t1',externalId:'DE1',grade:4,subject:'Thiết bị',title:'Bàn phím',kind:'teacher',formId:'FORM_ID_12345',ready:false,questions:0}]};
afterEach(()=>{cleanup();vi.unstubAllGlobals();vi.clearAllMocks();});
it('puts each import in its own feature page and reuses catalog data when switching pages',async()=>{
 const fetch=vi.fn(async()=>Response.json(catalog));vi.stubGlobal('fetch',fetch);
 render(<MemoryRouter initialEntries={['/giao-vien/lop-hoc']}><TeacherWorkspace user={user}/></MemoryRouter>);
 expect(await screen.findByText('4.1',{exact:true})).toBeTruthy();fireEvent.click(screen.getByRole('button',{name:'Import lớp học'}));expect(await screen.findByText('Import classes')).toBeTruthy();
 // The mock import remains mounted while a catalog refresh fails.
 fetch.mockRejectedValueOnce(Error('Synthetic unavailable'));fireEvent.click(screen.getByRole('button',{name:'Nhập xong'}));await screen.findByRole('alert');expect(screen.getByRole('dialog')).toBeTruthy();
});
it('shows contextual student/topic imports with search/filter computed on cached data',async()=>{
 const fetch=vi.fn(async()=>Response.json(catalog));vi.stubGlobal('fetch',fetch);
 render(<MemoryRouter initialEntries={['/giao-vien/hoc-sinh']}><TeacherWorkspace user={user}/></MemoryRouter>);
 await screen.findByText('Học sinh thử');expect(screen.getByRole('columnheader',{name:'Ghi chú'})).toBeTruthy();
 fireEvent.change(screen.getByLabelText('Tìm kiếm'),{target:{value:'không có'}});expect(screen.queryByText('Học sinh thử')).toBeNull();fireEvent.change(screen.getByLabelText('Tìm kiếm'),{target:{value:''}});
 fireEvent.click(screen.getByRole('link',{name:'Bộ đề'}));await screen.findByText('Bàn phím');expect(screen.getByRole('button',{name:'Import bộ đề'})).toBeTruthy();expect(screen.getByText('Chờ dữ liệu Forms')).toBeTruthy();
 await waitFor(()=>expect(fetch).toHaveBeenCalledTimes(1));
});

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
 expect(screen.getByLabelText('Số lần')).toHaveProperty('value','3');
 expect(screen.getByLabelText('Điểm đạt')).toHaveProperty('value','900');
 expect(screen.getByRole('option',{name:'Thiết bị — Bàn phím'})).toBeTruthy();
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
 expect(await screen.findByText('2 tiết trong tháng')).toBeTruthy();
 const note=await screen.findByLabelText('Ghi chú 4.1');
 fireEvent.change(note,{target:{value:'Ghi chú mới'}});
 fireEvent.click(screen.getByRole('button',{name:'Lưu ghi chú'}));
 await waitFor(()=>expect(fetch).toHaveBeenCalledWith('/api/teacher/stats/headcount-note',expect.objectContaining({method:'PUT'})));
});
