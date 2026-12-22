import { describe, it, expect } from 'vitest';
import { proxyApi } from '../../../apps/web/functions/api/[[path]].ts';
const env={API_ORIGIN:'https://school.supabase.co',APP_ORIGIN:'http://localhost:5173'};
describe('fixed-origin Pages proxy',()=>{
 it('preserves query, body, origin and cookies without forwarding client credentials',async()=>{
  let target='',body='',headers=new Headers();
  const upstream=(async(input:RequestInfo|URL,init?:RequestInit)=>{
   target=String(input);headers=new Headers(init?.headers);body=String(init?.body ? await new Response(init.body).text() : '');
   return new Response('{"ok":true}',{status:201,headers:{'Set-Cookie':'ic3_session=opaque; HttpOnly; Path=/; SameSite=Lax','Content-Type':'application/json'}});
  }) as typeof fetch;
  const response=await proxyApi(new Request('http://localhost:5173/api/auth/login?next=topics',{method:'POST',headers:{Origin:env.APP_ORIGIN,'Content-Type':'application/json',Cookie:'ic3_session=old',Authorization:'Bearer forged',apikey:'forged','X-Study-Owner':'school/A','X-Session-Role':'teacher'},body:'{"username":"a"}'}),env,upstream);
  expect(target).toBe('https://school.supabase.co/functions/v1/api/api/auth/login?next=topics');
  expect(body).toBe('{"username":"a"}');expect(headers.get('origin')).toBe(env.APP_ORIGIN);expect(headers.get('cookie')).toBe('ic3_session=old');
  expect(headers.get('X-Study-Owner')).toBe('school/A');expect(headers.get('X-Session-Role')).toBe('teacher');expect(headers.has('authorization')).toBe(false);expect(headers.has('apikey')).toBe(false);
  expect(response.status).toBe(201);expect(response.headers.get('set-cookie')).toContain('HttpOnly');expect(response.headers.get('cache-control')).toBe('no-store');
 });
 it('does not choose destination from query or follow an upstream redirect',async()=>{
  let destination='',mode:RequestRedirect|undefined;
  const upstream=(async(input:RequestInfo|URL,init?:RequestInit)=>{destination=String(input);mode=init?.redirect;return new Response(null,{status:302,headers:{Location:'https://foreign.example'}});}) as typeof fetch;
  const response=await proxyApi(new Request('http://localhost:5173/api/health?url=https://foreign.example'),env,upstream);
  expect(new URL(destination).origin).toBe(env.API_ORIGIN);expect(mode).toBe('manual');expect(response.status).toBe(302);
 });
 it('rejects insecure remote configuration',async()=>{
  const response=await proxyApi(new Request('http://localhost:5173/api/health'),{...env,API_ORIGIN:'http://foreign.example'});
  expect(response.status).toBe(503);
 });
});
