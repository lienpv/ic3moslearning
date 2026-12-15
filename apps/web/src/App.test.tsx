// @vitest-environment jsdom
import React from 'react';
import { afterEach, it, expect, vi } from 'vitest';
import { render, screen, cleanup, fireEvent } from '@testing-library/react';
import App from './App';
afterEach(()=>{cleanup();vi.unstubAllGlobals();});
it('shows the disconnected state and lets the user retry without reporting a false success',async()=>{
 let healthChecks=0;const request=vi.fn(async(url:string)=>{if(url==='/api/health'){healthChecks++;return healthChecks===1?new Response('{}',{status:503}):Response.json({ok:true,db:true});}if(url==='/api/auth/me')return new Response('{}',{status:401});return Response.json([]);});
 vi.stubGlobal('fetch',request);render(<App/>);
 expect(await screen.findByText('Chưa kết nối máy chủ')).toBeTruthy();
 fireEvent.click(screen.getByRole('button',{name:'Thử kết nối lại'}));
 expect(await screen.findByText('Đã sẵn sàng')).toBeTruthy();expect(healthChecks).toBe(2);
});
