import {it,expect,vi} from 'vitest';
import vm from 'node:vm';
import {createOfflineWorker} from './offlineWorker';
function runtime(){
 const handlers=new Map<string,any>(),stores=new Map<string,Map<string,Response>>();let offline=false;
 const absolute=(input:any)=>new URL(typeof input==='string'?input:input.url,'https://study.example').href;
 const cacheFor=(name:string)=>{if(!stores.has(name))stores.set(name,new Map());const entries=stores.get(name)!;return {async put(key:any,value:Response){entries.set(absolute(key),value.clone());},async match(key:any){return entries.get(absolute(key))?.clone();}};};
 const fetcher=vi.fn(async(input:any)=>{if(offline)throw Error('offline');return new Response('cached:'+new URL(absolute(input)).pathname,{status:200});});
 const scope={location:{origin:'https://study.example'},addEventListener:(name:string,fn:any)=>handlers.set(name,fn),skipWaiting:vi.fn(),clients:{claim:vi.fn()}};
 vm.runInNewContext(createOfflineWorker('v1',['/index.html','/assets/app-123.js']),{self:scope,caches:{open:async(name:string)=>cacheFor(name),keys:async()=>[...stores.keys()],delete:async(name:string)=>stores.delete(name)},fetch:fetcher,URL,Request,Response});
 return {scope,stores,fetcher,setOffline(){offline=true;},async lifecycle(name:string){let work:Promise<any>=Promise.resolve();handlers.get(name)?.({waitUntil:(p:Promise<any>)=>{work=p;}});await work;},async read(path:string,mode='same-origin',method='GET'):Promise<Response|null>{let response:Promise<Response>|null=null;handlers.get('fetch')?.({request:{url:'https://study.example'+path,mode,method},respondWith:(p:Promise<Response>)=>{response=p;}});return response?await response:null;}};
}
it('opens the cached shell and immutable assets without any network after installation',async()=>{const env=runtime();await env.lifecycle('install');env.setOffline();expect(await(await env.read('/hoc-sinh/lam-bai/t1','navigate'))?.text()).toBe('cached:/index.html');expect(await(await env.read('/assets/app-123.js'))?.text()).toBe('cached:/assets/app-123.js');});
it('never intercepts APIs or writes and never forces takeover of active quiz tabs',async()=>{const env=runtime();await env.lifecycle('install');await env.lifecycle('activate');env.setOffline();expect(await env.read('/api/auth/me','navigate')).toBeNull();expect(await env.read('/api/student/attempts','same-origin','POST')).toBeNull();expect(await env.read('/private-image')).toBeNull();expect(env.scope.skipWaiting).not.toHaveBeenCalled();expect(env.scope.clients.claim).not.toHaveBeenCalled();});