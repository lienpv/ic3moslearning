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

it.each([
 ['/', 'student'],
 ['/giao-vien', 'teacher'],
 ['/giao-vien/cau-hinh', 'teacher'],
 ['/hoc-sinh/lam-bai/test', 'student']
])('identifies a cached client tab from its same-origin page %s',async(page,role)=>{
 let selected:string|null=null;
 const upstream=(async(_input:RequestInfo|URL,init?:RequestInit)=>{
  selected=new Headers(init?.headers).get('X-Session-Role');
  return Response.json({ok:true});
 })as typeof fetch;
 await proxyApi(new Request(env.APP_ORIGIN+'/api/auth/me',{headers:{Referer:env.APP_ORIGIN+page,Cookie:'ic3_teacher_session='+'b'.repeat(64)}}),env,upstream);
 expect(selected).toBe(role);
});
it('preserves an explicit role and ignores foreign referrers',async()=>{
 const roles:(string|null)[]=[];
 const upstream=(async(_input:RequestInfo|URL,init?:RequestInit)=>{
  roles.push(new Headers(init?.headers).get('X-Session-Role'));
  return Response.json({ok:true});
 })as typeof fetch;
 await proxyApi(new Request(env.APP_ORIGIN+'/api/auth/me',{headers:{Referer:env.APP_ORIGIN+'/','X-Session-Role':'teacher'}}),env,upstream);
 await proxyApi(new Request(env.APP_ORIGIN+'/api/auth/me',{headers:{Referer:'https://foreign.example/giao-vien'}}),env,upstream);
 expect(roles).toEqual(['teacher',null]);
});

describe('public classes edge cache',()=>{
 function memoryCache(){
  const store=new Map<string,Response>();
  return {
   store,
   cache:{
    match:async(req:RequestInfo|URL)=>store.get(typeof req==='string'?req:req instanceof URL?req.href:req.url)?.clone(),
    put:async(req:RequestInfo|URL,res:Response)=>{store.set(typeof req==='string'?req:req instanceof URL?req.href:req.url,res.clone());}
   } as unknown as Cache
  };
 }
 it('caches GET /api/public/classes 200 responses, strips cookies, and serves cache hits',async()=>{
  const {cache}=memoryCache();
  let calls=0;
  let seenCookie:string|null=null;
  const waited:Promise<unknown>[]=[];
  const upstream=(async(_input:RequestInfo|URL,init?:RequestInit)=>{
   calls++;
   seenCookie=new Headers(init?.headers).get('cookie');
   return new Response('[{"id":"c1","name":"4.1"}]',{status:200,headers:{'Content-Type':'application/json','Set-Cookie':'should_strip=1'}});
  }) as typeof fetch;

  const first=await proxyApi(new Request(env.APP_ORIGIN+'/api/public/classes',{headers:{Cookie:'ic3_session=secret'}}),env,upstream,{cache,waitUntil:p=>waited.push(p)});
  await Promise.all(waited);
  expect(first.status).toBe(200);
  expect(seenCookie).toBeNull();
  expect(first.headers.get('set-cookie')).toBeNull();
  expect(first.headers.get('cache-control')).toBe('public, max-age=0, s-maxage=30, stale-while-revalidate=60');
  expect(await first.text()).toBe('[{"id":"c1","name":"4.1"}]');

  const second=await proxyApi(new Request(env.APP_ORIGIN+'/api/public/classes'),env,upstream,{cache,waitUntil:p=>waited.push(p)});
  expect(second.status).toBe(200);
  expect(await second.text()).toBe('[{"id":"c1","name":"4.1"}]');
  expect(calls).toBe(1);
 });
 it('keeps no-store on non-200 /api/public/classes and on student roster endpoints',async()=>{
  const {cache,store}=memoryCache();
  const upstream=(async()=>new Response('{"error":"busy"}',{status:503,headers:{'Content-Type':'application/json'}})) as typeof fetch;
  const fail=await proxyApi(new Request(env.APP_ORIGIN+'/api/public/classes'),env,upstream,{cache});
  expect(fail.status).toBe(503);
  expect(fail.headers.get('cache-control')).toBe('no-store');
  expect(store.size).toBe(0);

  const rosterUpstream=(async()=>new Response('{"status":"open","students":[]}',{status:200,headers:{'Content-Type':'application/json'}})) as typeof fetch;
  const roster=await proxyApi(new Request(env.APP_ORIGIN+'/api/public/classes/c1/students'),env,rosterUpstream,{cache});
  expect(roster.headers.get('cache-control')).toBe('no-store');
 });
});
