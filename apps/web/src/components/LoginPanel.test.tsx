// @vitest-environment jsdom
import React from 'react';
import {it,afterEach,expect,vi} from 'vitest';
import {render,screen,fireEvent,cleanup,waitFor} from '@testing-library/react';
import {LoginPanel,ChangePasswordPanel,parsePcMachine} from './LoginPanel';
afterEach(()=>{cleanup();localStorage.clear();window.history.replaceState({},'','/');vi.unstubAllGlobals();vi.restoreAllMocks();});
it('loads student names once per chosen class and sends a PIN preserving leading zeros',async()=>{
 const requests: {url:string;body?:string}[]=[];
 vi.stubGlobal('fetch',vi.fn(async(url:string,init?:RequestInit)=>{
  requests.push({url,body:init?.body as string|undefined});
  if(url==='/api/public/classes')return Response.json([{id:'class-a',name:'4.G1'}]);
  if(url.endsWith('/students'))return Response.json({status:'open',students:[{id:'student-a',fullName:'Học sinh mẫu'}]});
  if(url==='/api/student/login')return Response.json({fullName:'Học sinh mẫu',classId:'class-a'});
  return Response.json({kind:'student',id:'student-a',displayName:'Học sinh mẫu',schoolId:'school-a'});
 }));
 const onLogin=vi.fn();render(<LoginPanel teacher={false} onLogin={onLogin}/>);
 fireEvent.click(screen.getByRole('combobox',{name:'Lớp của em'}));fireEvent.click(await screen.findByRole('option',{name:'4.G1'}));
 await waitFor(()=>expect((screen.getByRole('combobox',{name:'Tên của em'})as HTMLButtonElement).disabled).toBe(false));fireEvent.click(screen.getByRole('combobox',{name:'Tên của em'}));fireEvent.click(await screen.findByRole('option',{name:'Học sinh mẫu'}));
 fireEvent.change(screen.getByLabelText('Mã PIN gồm 4 số'),{target:{value:'0012'}});fireEvent.click(screen.getByRole('button',{name:'Vào học'}));
 await waitFor(()=>expect(onLogin).toHaveBeenCalled());
 expect(JSON.parse(requests.find(r=>r.url==='/api/student/login')!.body!)).toEqual({studentId:'student-a',pin:'0012'});
 expect(requests.filter(r=>r.url.endsWith('/students'))).toHaveLength(1);
});
it('explains a locked class without attendance and disables its student selector',async()=>{
 vi.stubGlobal('fetch',vi.fn(async(path:string)=>{
  if(path==='/api/public/classes')return Response.json([{id:'class-a',name:'4.2'}]);
  if(path.endsWith('/students'))return Response.json({status:'chua',students:[]});
  return Response.json({});
 }));
 render(<LoginPanel teacher={false}onLogin={()=>{}}/>);
 fireEvent.click(screen.getByRole('combobox',{name:'Lớp của em'}));fireEvent.click(await screen.findByRole('option',{name:'4.2'}));
 expect(await screen.findByRole('status')).toHaveProperty('textContent','Lớp chưa được điểm danh hôm nay. Hãy báo giáo viên.');
 expect(screen.getByRole('combobox',{name:'Tên của em'})).toHaveProperty('disabled',true);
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

it('searches class labels and Vietnamese names locally without fetching on each typed character',async()=>{
 const requests:string[]=[];vi.stubGlobal('fetch',vi.fn(async(path:string)=>{requests.push(path);if(path==='/api/public/classes')return Response.json([{id:'c42',name:'4.2'},{id:'c510',name:'5.10'}]);if(path.endsWith('/students'))return Response.json({status:'open',students:[{id:'a',fullName:'Đặng An'},{id:'b',fullName:'Bình'}]});return Response.json({});}));render(<LoginPanel teacher={false}onLogin={()=>{}}/>);fireEvent.click(screen.getByRole('combobox',{name:'Lớp của em'}));await screen.findByRole('option',{name:'5.10'});const search=await screen.findByPlaceholderText('Gõ để tìm...');fireEvent.change(search,{target:{value:'5.10'}});fireEvent.keyDown(search,{key:'Enter'});await waitFor(()=>expect(requests).toContain('/api/public/classes/c510/students'));await waitFor(()=>expect((screen.getByRole('combobox',{name:'Tên của em'})as HTMLButtonElement).disabled).toBe(false));fireEvent.click(screen.getByRole('combobox',{name:'Tên của em'}));const names=await screen.findByPlaceholderText('Gõ để tìm...');fireEvent.change(names,{target:{value:'dang'}});expect(screen.queryByRole('option',{name:'Bình'})).toBeNull();fireEvent.keyDown(names,{key:'Enter'});expect(screen.getByRole('combobox',{name:'Tên của em'}).textContent).toContain('Đặng An');expect(requests.filter(path=>path.endsWith('/students'))).toHaveLength(1);
});
it('clears the prior student and PIN when changing class and reloads the roster on demand',async()=>{
 const requests:string[]=[];const counts=new Map<string,number>();
 vi.stubGlobal('fetch',vi.fn(async(path:string)=>{requests.push(path);if(path==='/api/public/classes')return Response.json([{id:'c42',name:'4.2'},{id:'c510',name:'5.10'}]);if(path.endsWith('/students')){const count=(counts.get(path)||0)+1;counts.set(path,count);return Response.json({status:'open',students:path.includes('c42')?[{id:'student-a',fullName:'Học sinh cũ'}]:count===1?[{id:'student-b',fullName:'Học sinh hiện có'}]:[{id:'student-b',fullName:'Học sinh hiện có'},{id:'student-c',fullName:'Học sinh mới'}]});}return Response.json({});}));
 render(<LoginPanel teacher={false}onLogin={()=>{}}/>);
 fireEvent.click(screen.getByRole('combobox',{name:'Lớp của em'}));fireEvent.click(await screen.findByRole('option',{name:'4.2'}));
 await waitFor(()=>expect((screen.getByRole('combobox',{name:'Tên của em'})as HTMLButtonElement).disabled).toBe(false));
 fireEvent.click(screen.getByRole('combobox',{name:'Tên của em'}));fireEvent.click(await screen.findByRole('option',{name:'Học sinh cũ'}));fireEvent.change(screen.getByLabelText('Mã PIN gồm 4 số'),{target:{value:'0012'}});
 fireEvent.click(screen.getByRole('combobox',{name:'Lớp của em'}));fireEvent.click(await screen.findByRole('option',{name:'5.10'}));
 await waitFor(()=>expect(requests).toContain('/api/public/classes/c510/students'));
 expect(screen.getByRole('combobox',{name:'Tên của em'}).textContent).toContain('— Chọn tên —');expect((screen.getByLabelText('Mã PIN gồm 4 số')as HTMLInputElement).value).toBe('');
 fireEvent.click(screen.getByRole('button',{name:'↻ Tải lại danh sách'}));await waitFor(()=>expect(counts.get('/api/public/classes/c510/students')).toBe(2));await waitFor(()=>expect((screen.getByRole('combobox',{name:'Tên của em'})as HTMLButtonElement).disabled).toBe(false));
 fireEvent.click(screen.getByRole('combobox',{name:'Tên của em'}));const search=await screen.findByPlaceholderText('Gõ để tìm...');fireEvent.change(search,{target:{value:'Học sinh mới'}});expect(await screen.findByRole('option',{name:'Học sinh mới'})).toBeTruthy();
});

it('keeps roster search fields outside the student credential form',async()=>{
 vi.stubGlobal('fetch',vi.fn(async(path:string)=>path==='/api/public/classes'?Response.json([{id:'c42',name:'4.2'}]):Response.json({status:'open',students:[{id:'a',fullName:'Đặng An'}]})));
 render(<LoginPanel teacher={false}onLogin={()=>{}}/>);
 fireEvent.click(screen.getByRole('combobox',{name:'Lớp của em'}));
 await screen.findByRole('option',{name:'4.2'});
 const search=screen.getByRole('searchbox',{name:'Tìm lớp của em'}) as HTMLInputElement;
 expect(search.form).toBeNull();
 expect(search.autocomplete).toBe('off');
 expect(screen.queryByLabelText('Mã PIN gồm 4 số')).toBeNull();
 fireEvent.click(screen.getByRole('option',{name:'4.2'}));
 await waitFor(()=>expect((screen.getByRole('combobox',{name:'Tên của em'})as HTMLButtonElement).disabled).toBe(false));
 const pin=screen.getByLabelText('Mã PIN gồm 4 số') as HTMLInputElement;
 expect(pin.type).toBe('password');
 expect(pin.form?.name).toBe('student-login');
 expect(pin.form?.querySelector('input[type="search"]')).toBeNull();
 fireEvent.click(screen.getByRole('combobox',{name:'Tên của em'}));
 expect((screen.getByRole('searchbox',{name:'Tìm tên của em'})as HTMLInputElement).form).toBeNull();
});

it('hides the PIN before a class policy is loaded and omits it when that class disables PIN',async()=>{
 const calls:{path:string;body?:string}[]=[],onLogin=vi.fn();
 vi.stubGlobal('fetch',vi.fn(async(path:string,init?:RequestInit)=>{
  calls.push({path,body:init?.body as string|undefined});
  if(path==='/api/public/classes')return Response.json([{id:'c42',name:'4.2'}]);
  if(path.endsWith('/students'))return Response.json({status:'open',pinRequired:false,students:[{id:'a',fullName:'Đặng An'}]});
  if(path==='/api/auth/me')return Response.json({kind:'student',id:'a',schoolId:'school',displayName:'Đặng An'});
  return Response.json({});
 }));
 render(<LoginPanel teacher={false}onLogin={onLogin}/>);
 expect(screen.queryByLabelText('Mã PIN gồm 4 số')).toBeNull();
 fireEvent.click(screen.getByRole('combobox',{name:'Lớp của em'}));
 fireEvent.click(await screen.findByRole('option',{name:'4.2'}));
 await waitFor(()=>expect((screen.getByRole('combobox',{name:'Tên của em'})as HTMLButtonElement).disabled).toBe(false));
 expect(screen.queryByLabelText('Mã PIN gồm 4 số')).toBeNull();
 fireEvent.click(screen.getByRole('combobox',{name:'Tên của em'}));
 fireEvent.click(screen.getByRole('option',{name:'Đặng An'}));
 fireEvent.click(screen.getByRole('button',{name:'Vào học'}));
 await waitFor(()=>expect(onLogin).toHaveBeenCalled());
 expect(JSON.parse(calls.find(call=>call.path==='/api/student/login')!.body!)).toEqual({studentId:'a'});
});
it('refreshes the selected class PIN policy when returning from the teacher tab',async()=>{
 let now=1_700_000_000_000;
 vi.spyOn(Date,'now').mockImplementation(()=>now);
 let pinRequired=true;
 vi.stubGlobal('fetch',vi.fn(async(path:string)=>{
  if(path==='/api/public/classes')return Response.json([{id:'c42',name:'4.2'}]);
  return Response.json({status:'open',pinRequired,students:[{id:'a',fullName:'Đặng An'}]});
 }));
 render(<LoginPanel teacher={false}onLogin={()=>{}}/>);
 fireEvent.click(screen.getByRole('combobox',{name:'Lớp của em'}));
 fireEvent.click(await screen.findByRole('option',{name:'4.2'}));
 await screen.findByLabelText('Mã PIN gồm 4 số');
 fireEvent.click(screen.getByRole('combobox',{name:'Tên của em'}));
 fireEvent.click(screen.getByRole('option',{name:'Đặng An'}));
 pinRequired=false;
 now+=4000;
 fireEvent.focus(window);
 await waitFor(()=>expect(screen.queryByLabelText('Mã PIN gồm 4 số')).toBeNull());
 expect(screen.getByRole('combobox',{name:'Tên của em'}).textContent).toContain('Đặng An');
 expect((screen.getByRole('button',{name:'Vào học'})as HTMLButtonElement).disabled).toBe(false);
 pinRequired=true;
 now+=4000;
 fireEvent.focus(window);
 await screen.findByLabelText('Mã PIN gồm 4 số');
 expect((screen.getByRole('button',{name:'Vào học'})as HTMLButtonElement).disabled).toBe(true);
});

it.each([['','0'],['12','12']])('sets the machine at login when the input is %j',async(input,expected)=>{
 const onLogin=vi.fn();
 vi.stubGlobal('fetch',vi.fn(async(path:string)=>{
  if(path==='/api/public/classes')return Response.json([{id:'c42',name:'4.2'}]);
  if(path.endsWith('/students'))return Response.json({status:'open',pinRequired:false,students:[{id:'a',fullName:'Đặng An'}]});
  if(path==='/api/auth/me')return Response.json({kind:'student',id:'a',schoolId:'school',displayName:'Đặng An'});
  return Response.json({});
 }));
 render(<LoginPanel teacher={false}onLogin={onLogin}/>);
 const machine=screen.getByLabelText('Số máy')as HTMLInputElement;
 expect(machine.required).toBe(false);
 fireEvent.change(machine,{target:{value:input}});
 fireEvent.click(screen.getByRole('combobox',{name:'Lớp của em'}));
 fireEvent.click(await screen.findByRole('option',{name:'4.2'}));
 await waitFor(()=>expect((screen.getByRole('combobox',{name:'Tên của em'})as HTMLButtonElement).disabled).toBe(false));
 fireEvent.click(screen.getByRole('combobox',{name:'Tên của em'}));
 fireEvent.click(screen.getByRole('option',{name:'Đặng An'}));
 fireEvent.click(screen.getByRole('button',{name:'Vào học'}));
 await waitFor(()=>expect(onLogin).toHaveBeenCalledWith(expect.objectContaining({kind:'student',id:'a',machine:expected})));
});

it('shows school selector for multiple schools, filters classes, and persists selection',async()=>{
 localStorage.clear();
 vi.stubGlobal('fetch',vi.fn(async(path:string)=>{
  if(path==='/api/public/classes')return Response.json([
   {id:'c1',name:'4.1',schoolId:'s1',school:'TH A',schoolCode:'THA',schoolLabel:'TH A'},
   {id:'c2',name:'4.1',schoolId:'s2',school:'CS 2',schoolCode:'THB2',parentSchool:'TH B',schoolLabel:'TH B — CS 2'}
  ]);
  if(path.endsWith('/students'))return Response.json({status:'open',pinRequired:false,students:[{id:'st2',fullName:'Lê Bình'}]});
  return Response.json({});
 }));
 render(<LoginPanel teacher={false} onLogin={()=>{}}/>);
 const schoolBox=await screen.findByRole('combobox',{name:'Trường hoặc cơ sở của em'});
 expect((screen.getByRole('combobox',{name:'Lớp của em'}) as HTMLButtonElement).disabled).toBe(true);
 fireEvent.click(schoolBox);
 fireEvent.click(await screen.findByRole('option',{name:'TH B — CS 2'}));
 expect(localStorage.getItem('ic3.student.schoolId')).toBe('s2');
 await waitFor(()=>expect((screen.getByRole('combobox',{name:'Lớp của em'}) as HTMLButtonElement).disabled).toBe(false));
 fireEvent.click(screen.getByRole('combobox',{name:'Lớp của em'}));
 const options=await screen.findAllByRole('option',{name:'4.1'});
 expect(options).toHaveLength(1);
 fireEvent.click(options[0]);
 await waitFor(()=>expect((screen.getByRole('combobox',{name:'Tên của em'}) as HTMLButtonElement).disabled).toBe(false));
 localStorage.clear();
});

it('renders cached classes immediately via SWR and retains them if background refresh fails',async()=>{
 localStorage.setItem('ic3.public.classes.v1',JSON.stringify({savedAt:Date.now(),classes:[{id:'c-cached',name:'4.9'}]}));
 vi.stubGlobal('fetch',vi.fn(async()=>Response.json({error:'offline'},{status:503})));
 render(<LoginPanel teacher={false} onLogin={()=>{}}/>);
 fireEvent.click(screen.getByRole('combobox',{name:'Lớp của em'}));
 expect(await screen.findByRole('option',{name:'4.9'})).toBeTruthy();
 expect(screen.queryByRole('alert')).toBeNull();
});

it('throttles rapid window focus roster reloads while allowing manual reload immediately',async()=>{
 let now=1_700_000_000_000;
 vi.spyOn(Date,'now').mockImplementation(()=>now);
 let rosterCalls=0;
 vi.stubGlobal('fetch',vi.fn(async(path:string)=>{
  if(path==='/api/public/classes')return Response.json([{id:'c42',name:'4.2'}]);
  rosterCalls++;
  return Response.json({status:'open',pinRequired:false,students:[{id:'a',fullName:'Đặng An'}]});
 }));
 render(<LoginPanel teacher={false} onLogin={()=>{}}/>);
 fireEvent.click(screen.getByRole('combobox',{name:'Lớp của em'}));
 fireEvent.click(await screen.findByRole('option',{name:'4.2'}));
 await waitFor(()=>expect(rosterCalls).toBe(1));
 // Rapid focus within 3s cooldown should NOT re-fetch.
 now+=500;
 fireEvent.focus(window);
 await new Promise(resolve=>setTimeout(resolve,150));
 expect(rosterCalls).toBe(1);
 // Manual reload bypasses cooldown immediately.
 fireEvent.click(screen.getByRole('button',{name:'↻ Tải lại danh sách'}));
 await waitFor(()=>expect(rosterCalls).toBe(2));
});

it('parses pc query values to numeric machine numbers stripping leading zeros',()=>{
 expect(parsePcMachine('PC099')).toBe('99');
 expect(parsePcMachine('...005')).toBe('5');
 expect(parsePcMachine('LAB2-PC005')).toBe('5');
 expect(parsePcMachine('PC000')).toBe('0');
 expect(parsePcMachine('123')).toBe('123');
 expect(parsePcMachine('PC')).toBe('');
 expect(parsePcMachine('')).toBe('');
 expect(parsePcMachine(null)).toBe('');
});

it('auto-fills student machine input from ?pc= query param, persists it, and submits it on login',async()=>{
 window.history.replaceState({},'','/?pc=PC099');
 const onLogin=vi.fn();
 vi.stubGlobal('fetch',vi.fn(async(path:string)=>{
  if(path==='/api/public/classes')return Response.json([{id:'c42',name:'4.2'}]);
  if(path.endsWith('/students'))return Response.json({status:'open',pinRequired:false,students:[{id:'a',fullName:'Đặng An'}]});
  if(path==='/api/auth/me')return Response.json({kind:'student',id:'a',schoolId:'school',displayName:'Đặng An'});
  return Response.json({});
 }));
 const {unmount}=render(<LoginPanel teacher={false} onLogin={onLogin}/>);
 expect((screen.getByLabelText('Số máy') as HTMLInputElement).value).toBe('99');
 expect(localStorage.getItem('ic3.student.pcMachine')).toBe('99');
 fireEvent.click(screen.getByRole('combobox',{name:'Lớp của em'}));
 fireEvent.click(await screen.findByRole('option',{name:'4.2'}));
 await waitFor(()=>expect((screen.getByRole('combobox',{name:'Tên của em'}) as HTMLButtonElement).disabled).toBe(false));
 fireEvent.click(screen.getByRole('combobox',{name:'Tên của em'}));
 fireEvent.click(screen.getByRole('option',{name:'Đặng An'}));
 fireEvent.click(screen.getByRole('button',{name:'Vào học'}));
 await waitFor(()=>expect(onLogin).toHaveBeenCalledWith(expect.objectContaining({kind:'student',id:'a',machine:'99'})));
 unmount();

 // Visiting "/" after logout retains the remembered machine number
 window.history.replaceState({},'','/');
 const second=render(<LoginPanel teacher={false} onLogin={()=>{}}/>);
 expect((screen.getByLabelText('Số máy') as HTMLInputElement).value).toBe('99');
 second.unmount();

 // Different ?pc= value overrides the remembered machine number
 window.history.replaceState({},'','/?PC=MAY005');
 render(<LoginPanel teacher={false} onLogin={()=>{}}/>);
 expect((screen.getByLabelText('Số máy') as HTMLInputElement).value).toBe('5');
});
