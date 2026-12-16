// @vitest-environment jsdom
import React from 'react';
import { afterEach, it, expect, vi } from 'vitest';
import { render, screen, cleanup, fireEvent } from '@testing-library/react';
import App from './App';
afterEach(()=>{cleanup();vi.unstubAllGlobals();window.history.replaceState(null,'','/');});
it('shows the disconnected state and lets the user retry without reporting a false success',async()=>{
 let healthChecks=0;const request=vi.fn(async(url:string)=>{if(url==='/api/health'){healthChecks++;return healthChecks===1?new Response('{}',{status:503}):Response.json({ok:true,db:true});}if(url==='/api/auth/me')return new Response('{}',{status:401});return Response.json([]);});
 vi.stubGlobal('fetch',request);render(<App/>);
 expect(await screen.findByText('Chưa kết nối máy chủ')).toBeTruthy();
 fireEvent.click(screen.getByRole('button',{name:'Thử kết nối lại'}));
 expect(await screen.findByText('Đã sẵn sàng')).toBeTruthy();expect(healthChecks).toBe(2);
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
