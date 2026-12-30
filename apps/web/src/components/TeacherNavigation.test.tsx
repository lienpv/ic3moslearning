// @vitest-environment jsdom
import React from 'react';
import {afterEach,expect,it,vi} from 'vitest';
import {act,cleanup,fireEvent,render,screen,within} from '@testing-library/react';
import {MemoryRouter} from 'react-router-dom';
import {TeacherNavigation} from './TeacherNavigation';
import {teacherNavigation} from './teacher-menu';
afterEach(()=>{cleanup();vi.unstubAllGlobals();});
function mount(role:'admin'|'manager'|'teacher'='teacher'){return render(<MemoryRouter><TeacherNavigation displayName="Giáo viên thử" role={role}/></MemoryRouter>);}
it('starts in teaching and keeps only one group open, with all requested destinations',()=>{
 mount('teacher');const nav=screen.getByRole('navigation');
 expect(within(nav).getAllByRole('button',{expanded:true}).map(el=>el.textContent)).toEqual(['HOẠT ĐỘNG GIẢNG DẠY']);
 expect(within(nav).getAllByRole('link').map(el=>el.textContent)).toEqual(['Điểm danh','Giao bài','Theo dõi kết quả','Chế độ thi/Ôn tập','AI & Tích hợp']);
 for(const group of teacherNavigation){
  const heading=within(nav).getByRole('button',{name:group.title});
  if(heading.getAttribute('aria-expanded')!=='true')fireEvent.click(heading);
  expect(within(nav).getAllByRole('button',{expanded:true})).toHaveLength(1);
  const expected=group.items.filter(item=>!('adminOnly'in item&&item.adminOnly)).map(item=>item.title);
  expect(within(nav).getAllByRole('link').map(el=>el.textContent)).toEqual(expected);
  fireEvent.click(heading);expect(within(nav).queryAllByRole('link')).toHaveLength(0);
 }
});
it('shows Cơ sở dữ liệu under HỆ THỐNG only for admin',()=>{
 const view=mount('admin');
 const nav=screen.getByRole('navigation');
 fireEvent.click(within(nav).getByRole('button',{name:'HỆ THỐNG'}));
 expect(within(nav).getByRole('link',{name:'Cơ sở dữ liệu'})).toBeTruthy();
 view.unmount();
 mount('teacher');
 const navTeacher=screen.getByRole('navigation');
 fireEvent.click(within(navTeacher).getByRole('button',{name:'HỆ THỐNG'}));
 expect(within(navTeacher).queryByRole('link',{name:'Cơ sở dữ liệu'})).toBeNull();
});
it('hides compact navigation, closes with Escape/backdrop/selection, and restores scrolling',()=>{
 vi.stubGlobal('matchMedia',()=>({matches:true,addEventListener:vi.fn(),removeEventListener:vi.fn()}));mount();
 expect(screen.queryByRole('navigation')).toBeNull();expect(document.body.style.overflow).not.toBe('hidden');
 const toggle=screen.getByRole('button',{name:'Mở menu'});fireEvent.click(toggle);
 expect(screen.getByRole('dialog',{name:'Menu giáo viên'})).toBeTruthy();expect(document.body.style.overflow).toBe('hidden');
 fireEvent.keyDown(document,{key:'Escape'});expect(screen.queryByRole('dialog')).toBeNull();expect(document.activeElement).toBe(toggle);
 fireEvent.click(toggle);fireEvent.click(document.querySelector('.teacher-menu-backdrop')!);expect(screen.queryByRole('navigation')).toBeNull();
 fireEvent.click(toggle);fireEvent.click(screen.getByRole('link',{name:'Giao bài'}));expect(screen.queryByRole('navigation')).toBeNull();expect(document.body.style.overflow).not.toBe('hidden');
});
it('restores desktop navigation when the screen grows and hides it after returning to compact',()=>{
 let changed:()=>void=()=>{};const media={matches:true,addEventListener:vi.fn((_type:string,cb:()=>void)=>{changed=cb;}),removeEventListener:vi.fn()};
 vi.stubGlobal('matchMedia',()=>media);mount();expect(screen.queryByRole('navigation')).toBeNull();
 act(()=>{media.matches=false;changed();});expect(screen.getByRole('navigation')).toBeTruthy();
 act(()=>{media.matches=true;changed();});expect(screen.queryByRole('navigation')).toBeNull();
});
