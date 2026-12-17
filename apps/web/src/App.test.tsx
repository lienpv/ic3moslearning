// @vitest-environment jsdom
import React from 'react';
import { afterEach, it, expect, vi } from 'vitest';
import { render, screen, cleanup, fireEvent,waitFor,act } from '@testing-library/react';
import App from './App';
// These tests exercise auth ownership; quiz rendering/storage have separate coverage.
vi.mock('./pages/student/StudentWorkspace',()=>({default:({user}:{user:{displayName:string}})=><h2>{user.displayName}</h2>}));
afterEach(()=>{cleanup();vi.unstubAllGlobals();window.history.replaceState(null,'','/');});
it('shows the disconnected state and lets the user retry without reporting a false success',async()=>{
 let healthChecks=0;const request=vi.fn(async(url:string)=>{if(url==='/api/health'){healthChecks++;return healthChecks===1?new Response('{}',{status:503}):Response.json({ok:true,db:true});}if(url==='/api/auth/me')return new Response('{}',{status:401});return Response.json([]);});
 vi.stubGlobal('fetch',request);render(<App/>);
 expect(await screen.findByText('Chưa kết nối máy chủ')).toBeTruthy();
 fireEvent.click(screen.getByRole('button',{name:'Thử kết nối lại'}));
 expect(await screen.findByText('Đã sẵn sàng')).toBeTruthy();expect(healthChecks).toBe(2);
});
it('ignores a late bootstrap actor after a different student has signed in',async()=>{
 let release:(response:Response)=>void=()=>{},meCalls=0;const old=new Promise<Response>(r=>release=r),a={kind:'student',id:'A',schoolId:'school',displayName:'Học sinh A'},b={...a,id:'B',displayName:'Học sinh B'};
 vi.stubGlobal('fetch',vi.fn(async(path:string)=>{if(path==='/api/health')return Response.json({ok:true,db:true});if(path==='/api/auth/me')return ++meCalls===1?old:Response.json(b);if(path==='/api/public/classes')return Response.json([{id:'c1',name:'4.A'}]);if(path.endsWith('/students'))return Response.json([{id:'B',fullName:'Học sinh B'}]);return Response.json([]);}));
 render(<App/>);await screen.findByRole('option',{name:'4.A'});fireEvent.change(screen.getByLabelText('Lớp của em'),{target:{value:'c1'}});await screen.findByRole('option',{name:'Học sinh B'});fireEvent.change(screen.getByLabelText('Tên của em'),{target:{value:'B'}});fireEvent.change(screen.getByLabelText('Mã PIN gồm 4 số'),{target:{value:'1234'}});fireEvent.click(screen.getByRole('button',{name:'Vào lớp học'}));await screen.findByRole('heading',{name:'Học sinh B'});await act(async()=>release(Response.json(a)));await waitFor(()=>expect(screen.getByRole('heading',{name:'Học sinh B'})).toBeTruthy());expect(screen.queryByText('Học sinh A')).toBeNull();
});
it('invalidates bootstrap when login begins, before the post-login actor request completes',async()=>{
 let oldResolve:(r:Response)=>void=()=>{},newResolve:(r:Response)=>void=()=>{},calls=0;const old=new Promise<Response>(r=>oldResolve=r),next=new Promise<Response>(r=>newResolve=r),a={kind:'student',id:'A',schoolId:'school',displayName:'Học sinh A'},b={...a,id:'B',displayName:'Học sinh B'};
 vi.stubGlobal('fetch',vi.fn(async(path:string)=>{if(path==='/api/health')return Response.json({ok:true,db:true});if(path==='/api/auth/me')return ++calls===1?old:next;if(path==='/api/public/classes')return Response.json([{id:'c1',name:'4.A'}]);if(path.endsWith('/students'))return Response.json([{id:'B',fullName:'Học sinh B'}]);return Response.json([]);}));
 render(<App/>);await screen.findByRole('option',{name:'4.A'});fireEvent.change(screen.getByLabelText('Lớp của em'),{target:{value:'c1'}});await screen.findByRole('option',{name:'Học sinh B'});fireEvent.change(screen.getByLabelText('Tên của em'),{target:{value:'B'}});fireEvent.change(screen.getByLabelText('Mã PIN gồm 4 số'),{target:{value:'1234'}});fireEvent.click(screen.getByRole('button',{name:'Vào lớp học'}));await waitFor(()=>expect(calls).toBe(2));await act(async()=>oldResolve(Response.json(a)));expect(screen.queryByText('Học sinh A')).toBeNull();await act(async()=>newResolve(Response.json(b)));await screen.findByRole('heading',{name:'Học sinh B'});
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
