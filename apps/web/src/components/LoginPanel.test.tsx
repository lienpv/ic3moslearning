// @vitest-environment jsdom
import React from 'react';
import {it,afterEach,expect,vi} from 'vitest';
import {render,screen,fireEvent,cleanup,waitFor} from '@testing-library/react';
import {LoginPanel,ChangePasswordPanel} from './LoginPanel';
afterEach(()=>{cleanup();vi.unstubAllGlobals();});
it('loads student names once per chosen class and sends a PIN preserving leading zeros',async()=>{
 const requests: {url:string;body?:string}[]=[];
 vi.stubGlobal('fetch',vi.fn(async(url:string,init?:RequestInit)=>{
  requests.push({url,body:init?.body as string|undefined});
  if(url==='/api/public/classes')return Response.json([{id:'class-a',name:'4.G1'}]);
  if(url.endsWith('/students'))return Response.json([{id:'student-a',fullName:'Học sinh mẫu'}]);
  if(url==='/api/student/login')return Response.json({fullName:'Học sinh mẫu',classId:'class-a'});
  return Response.json({kind:'student',id:'student-a',displayName:'Học sinh mẫu',schoolId:'school-a'});
 }));
 const onLogin=vi.fn();render(<LoginPanel teacher={false} onLogin={onLogin}/>);
 await screen.findByRole('option',{name:'4.G1'});fireEvent.change(screen.getByLabelText('Lớp của em'),{target:{value:'class-a'}});
 await screen.findByRole('option',{name:'Học sinh mẫu'});fireEvent.change(screen.getByLabelText('Tên của em'),{target:{value:'student-a'}});
 fireEvent.change(screen.getByLabelText('Mã PIN gồm 4 số'),{target:{value:'0012'}});fireEvent.click(screen.getByRole('button',{name:'Vào lớp học'}));
 await waitFor(()=>expect(onLogin).toHaveBeenCalled());
 expect(JSON.parse(requests.find(r=>r.url==='/api/student/login')!.body!)).toEqual({studentId:'student-a',pin:'0012'});
 expect(requests.filter(r=>r.url.endsWith('/students'))).toHaveLength(1);
});
it('shows the server login error without losing the entered username',async()=>{
 vi.stubGlobal('fetch',vi.fn(async()=>Response.json({error:'Sai tên đăng nhập hoặc mật khẩu'},{status:401})));
 render(<LoginPanel teacher onLogin={vi.fn()}/>);
 fireEvent.change(screen.getByLabelText('Tên đăng nhập'),{target:{value:'teacher-demo'}});fireEvent.change(screen.getByLabelText('Mật khẩu'),{target:{value:'wrong'}});
 fireEvent.click(screen.getByRole('button',{name:'Đăng nhập'}));expect(await screen.findByRole('alert')).toHaveProperty('textContent','Sai tên đăng nhập hoặc mật khẩu');expect((screen.getByLabelText('Tên đăng nhập') as HTMLInputElement).value).toBe('teacher-demo');
});
it('requires matching new passwords before submitting a change',async()=>{
 const fetch=vi.fn();vi.stubGlobal('fetch',fetch);render(<ChangePasswordPanel onChanged={vi.fn()}/>);
 fireEvent.change(screen.getByLabelText('Mật khẩu hiện tại'),{target:{value:'temporary123'}});fireEvent.change(screen.getByLabelText('Mật khẩu mới'),{target:{value:'new-password-123'}});fireEvent.change(screen.getByLabelText('Nhập lại mật khẩu mới'),{target:{value:'a-different-password'}});
 fireEvent.click(screen.getByRole('button',{name:'Lưu mật khẩu mới'}));expect(await screen.findByRole('alert')).toHaveProperty('textContent','Hai lần nhập mật khẩu mới chưa khớp.');expect(fetch).not.toHaveBeenCalled();
});
it('keeps a committed password change successful when session refresh fails, and retries only the refresh',async()=>{
 const fetch=vi.fn(async()=>new Response(null,{status:204})),changed=vi.fn().mockRejectedValueOnce(Error('Network unavailable')).mockResolvedValueOnce(undefined);
 vi.stubGlobal('fetch',fetch);render(<ChangePasswordPanel onChanged={changed}/>);
 fireEvent.change(screen.getByLabelText('Mật khẩu hiện tại'),{target:{value:'temporary123'}});fireEvent.change(screen.getByLabelText('Mật khẩu mới'),{target:{value:'new-password-123'}});fireEvent.change(screen.getByLabelText('Nhập lại mật khẩu mới'),{target:{value:'new-password-123'}});
 fireEvent.click(screen.getByRole('button',{name:'Lưu mật khẩu mới'}));
 expect(await screen.findByText('Mật khẩu đã được đổi')).toBeTruthy();
 fireEvent.click(screen.getByRole('button',{name:'Vào trang giáo viên'}));
 await waitFor(()=>expect(changed).toHaveBeenCalledTimes(2));expect(fetch).toHaveBeenCalledTimes(1);
});
