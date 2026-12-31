// @vitest-environment jsdom
import React from 'react';
import { afterEach, it, expect, vi } from 'vitest';
import { render, screen, cleanup, fireEvent,waitFor,act } from '@testing-library/react';
import App from './App';
import {rememberStudent,readStudent,forgetStudent} from './lib/offlineSession';
// These tests exercise auth ownership; quiz rendering/storage have separate coverage.
vi.mock('./pages/student/StudentWorkspace',()=>({default:({user}:{user:{displayName:string}})=><h2>{user.displayName}</h2>}));
afterEach(()=>{cleanup();forgetStudent();vi.unstubAllGlobals();window.history.replaceState(null,'','/');});
it('shows the disconnected state and lets the user retry without reporting a false success',async()=>{
 let healthChecks=0;const request=vi.fn(async(url:string)=>{if(url==='/api/health'){healthChecks++;return healthChecks===1?new Response('{}',{status:503}):Response.json({ok:true,db:true});}if(url==='/api/auth/me')return new Response('{}',{status:401});return Response.json([]);});
 vi.stubGlobal('fetch',request);render(<App/>);
 expect(await screen.findByText('Chưa kết nối máy chủ')).toBeTruthy();
 fireEvent.click(screen.getByRole('button',{name:'Thử kết nối lại'}));
 await waitFor(()=>expect(screen.queryByText('Chưa kết nối máy chủ')).toBeNull());expect(healthChecks).toBe(2);
});
it('ignores a late bootstrap actor after a different student has signed in',async()=>{
 let release:(response:Response)=>void=()=>{},meCalls=0;const old=new Promise<Response>(r=>release=r),a={kind:'student',id:'A',schoolId:'school',displayName:'Học sinh A'},b={...a,id:'B',displayName:'Học sinh B'};
 vi.stubGlobal('fetch',vi.fn(async(path:string)=>{if(path==='/api/health')return Response.json({ok:true,db:true});if(path==='/api/auth/me')return ++meCalls===1?old:Response.json(b);if(path==='/api/public/classes')return Response.json([{id:'c1',name:'4.A'}]);if(path.endsWith('/students'))return Response.json({status:'open',students:[{id:'B',fullName:'Học sinh B'}]});return Response.json([]);}));
 render(<App/>);fireEvent.click(screen.getByRole('combobox',{name:'Lớp của em'}));fireEvent.click(await screen.findByRole('option',{name:'4.A'}));await waitFor(()=>expect((screen.getByRole('combobox',{name:'Tên của em'})as HTMLButtonElement).disabled).toBe(false));fireEvent.click(screen.getByRole('combobox',{name:'Tên của em'}));fireEvent.click(await screen.findByRole('option',{name:'Học sinh B'}));fireEvent.change(screen.getByLabelText('Mã PIN gồm 4 số'),{target:{value:'1234'}});fireEvent.click(screen.getByRole('button',{name:'Vào học'}));await screen.findByRole('heading',{name:'Học sinh B'});await act(async()=>release(Response.json(a)));await waitFor(()=>expect(screen.getByRole('heading',{name:'Học sinh B'})).toBeTruthy());expect(screen.queryByText('Học sinh A')).toBeNull();
});
it('invalidates bootstrap when login begins, before the post-login actor request completes',async()=>{
 let oldResolve:(r:Response)=>void=()=>{},newResolve:(r:Response)=>void=()=>{},calls=0;const old=new Promise<Response>(r=>oldResolve=r),next=new Promise<Response>(r=>newResolve=r),a={kind:'student',id:'A',schoolId:'school',displayName:'Học sinh A'},b={...a,id:'B',displayName:'Học sinh B'};
 vi.stubGlobal('fetch',vi.fn(async(path:string)=>{if(path==='/api/health')return Response.json({ok:true,db:true});if(path==='/api/auth/me')return ++calls===1?old:next;if(path==='/api/public/classes')return Response.json([{id:'c1',name:'4.A'}]);if(path.endsWith('/students'))return Response.json({status:'open',students:[{id:'B',fullName:'Học sinh B'}]});return Response.json([]);}));
 render(<App/>);fireEvent.click(screen.getByRole('combobox',{name:'Lớp của em'}));fireEvent.click(await screen.findByRole('option',{name:'4.A'}));await waitFor(()=>expect((screen.getByRole('combobox',{name:'Tên của em'})as HTMLButtonElement).disabled).toBe(false));fireEvent.click(screen.getByRole('combobox',{name:'Tên của em'}));fireEvent.click(await screen.findByRole('option',{name:'Học sinh B'}));fireEvent.change(screen.getByLabelText('Mã PIN gồm 4 số'),{target:{value:'1234'}});fireEvent.click(screen.getByRole('button',{name:'Vào học'}));await waitFor(()=>expect(calls).toBe(2));await act(async()=>oldResolve(Response.json(a)));expect(screen.queryByText('Học sinh A')).toBeNull();await act(async()=>newResolve(Response.json(b)));await screen.findByRole('heading',{name:'Học sinh B'});
});
it('keeps the current teacher feature route when restoring a signed-in session',async()=>{
 window.history.replaceState(null,'','/giao-vien/hoc-sinh');
 vi.stubGlobal('fetch',vi.fn(async(url:string)=>{
  if(url==='/api/health')return Response.json({ok:true,db:true});
  if(url==='/api/auth/me')return Response.json({kind:'teacher',id:'t1',schoolId:'s1',displayName:'Synthetic',mustChangePassword:false});
  return Response.json({classes:[],students:[],topics:[]});
 }));
 render(<App/>);expect(await screen.findByRole('heading',{name:'Học sinh',level:1})).toBeTruthy();expect(window.location.pathname).toBe('/giao-vien/hoc-sinh');
});

it('offers only the same-tab saved student when bootstrap has a network failure, then adopts the verified online owner',async()=>{
 const a={kind:'student' as const,id:'A',schoolId:'school',displayName:'Học sinh A'},b={...a,id:'B',displayName:'Học sinh B'};let offline=true;
 rememberStudent(a);vi.stubGlobal('fetch',vi.fn(async(path:string)=>{if(offline)throw new TypeError('network');if(path==='/api/auth/me')return Response.json(b);if(path==='/api/health')return Response.json({ok:true,db:true});return Response.json([]);}));
 render(<App/>);fireEvent.click(await screen.findByRole('button',{name:'Tiếp tục bài đã lưu của Học sinh A'}));expect(await screen.findByRole('heading',{name:'Học sinh A'})).toBeTruthy();expect(screen.getByText(/Đang làm bản lưu trên máy/)).toBeTruthy();
 offline=false;await act(async()=>window.dispatchEvent(new Event('online')));expect(await screen.findByRole('heading',{name:'Học sinh B'})).toBeTruthy();expect(screen.queryByRole('heading',{name:'Học sinh A'})).toBeNull();
});
it('does not treat an expired server session as permission to restore a saved student',async()=>{
 rememberStudent({kind:'student',id:'A',schoolId:'school',displayName:'Học sinh A'});vi.stubGlobal('fetch',vi.fn(async(path:string)=>path==='/api/auth/me'?new Response('{}',{status:401}):Response.json([])));render(<App/>);
 await waitFor(()=>expect(readStudent()).toBeNull());expect(screen.queryByRole('button',{name:/Tiếp tục bài đã lưu/})).toBeNull();
});
it('shows session restoring message instead of flashing login on F5 inside quiz route',async()=>{
 window.history.replaceState(null,'','/hoc-sinh/lam-bai/t1');
 const a={kind:'student' as const,id:'A',schoolId:'school',displayName:'Học sinh A'};
 rememberStudent(a);
 let resolveMe!:(response:Response)=>void;
 const pendingMe=new Promise<Response>(resolve=>{resolveMe=resolve;});
 vi.stubGlobal('fetch',vi.fn(async(path:string)=>{
  if(path==='/api/auth/me')return pendingMe;
  return Response.json({ok:true,db:true});
 }));
 render(<App/>);
 expect(screen.getByText('Đang tải dữ liệu...')).toBeTruthy();
 expect(screen.getByRole('progressbar',{name:'Đang tải dữ liệu'})).toBeTruthy();
 expect(screen.queryByRole('heading',{name:'Đăng nhập'})).toBeNull();
 await act(async()=>resolveMe(Response.json(a)));
 expect(await screen.findByRole('heading',{name:'Học sinh A'})).toBeTruthy();
 expect(window.location.pathname).toBe('/hoc-sinh/lam-bai/t1');
});
it('preserves the remembered student on transient 503 and recovers automatically on retry',async()=>{
 vi.useFakeTimers();
 try{
  const a={kind:'student' as const,id:'A',schoolId:'school',displayName:'Học sinh A'};
  rememberStudent(a);
  let meCalls=0;
  vi.stubGlobal('fetch',vi.fn(async(path:string)=>{
   if(path==='/api/auth/me'){
    meCalls++;
    return meCalls===1?Response.json({error:'Tạm thời bận'},{status:503}):Response.json(a);
   }
   if(path==='/api/health')return Response.json({ok:true,db:true});
   return Response.json([]);
  }));
  render(<App/>);
  await act(async()=>{await Promise.resolve();await Promise.resolve();});
  expect(screen.getByRole('button',{name:'Tiếp tục bài đã lưu của Học sinh A'})).toBeTruthy();
  expect(readStudent()?.id).toBe('A');
  await act(async()=>{await vi.advanceTimersByTimeAsync(1500);});
  expect(meCalls).toBe(2);
  expect(screen.getByRole('heading',{name:'Học sinh A'})).toBeTruthy();
 }finally{
  vi.useRealTimers();
 }
});