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
