import {createHash} from 'node:crypto';
import type {Plugin} from 'vite';
export function createOfflineWorker(version:string,assets:string[]){
 if(!assets.includes('/index.html')||assets.some(path=>path!=='/index.html'&&!/^\/assets\/[a-zA-Z0-9_.-]+$/.test(path)))throw Error('Only public build assets may be precached');
 return `const CACHE=${JSON.stringify('ic3-shell-'+version)},ASSETS=${JSON.stringify(assets)};
self.addEventListener('install',event=>event.waitUntil((async()=>{
 const existed=(await caches.keys()).includes(CACHE);
 try{const responses=await Promise.all(ASSETS.map(async path=>{const response=await fetch(path,{cache:'reload',credentials:'omit'});if(!response.ok)throw Error('Incomplete offline build');return response;}));const cache=await caches.open(CACHE);await Promise.all(responses.map((response,index)=>cache.put(ASSETS[index],new Response(response.body,{status:response.status,statusText:response.statusText,headers:response.headers}))));}
 catch(error){if(!existed)await caches.delete(CACHE);throw error;}
})()));
self.addEventListener('activate',event=>event.waitUntil((async()=>{for(const key of await caches.keys())if(key.startsWith('ic3-shell-')&&key!==CACHE)await caches.delete(key);})()));
self.addEventListener('fetch',event=>{
 const request=event.request,url=new URL(request.url);
 if(request.method!=='GET'||url.origin!==self.location.origin||url.pathname.startsWith('/api/'))return;
 const navigation=request.mode==='navigate'&&(url.pathname==='/'||url.pathname==='/giao-vien'||url.pathname.startsWith('/giao-vien/')||url.pathname.startsWith('/hoc-sinh/'));
 const path=navigation?'/index.html':url.pathname;if(!navigation&&!ASSETS.includes(path))return;
 event.respondWith((async()=>{const cache=await caches.open(CACHE);return await cache.match(path)||fetch(request);})());
});`;
}
export function offlineShellPlugin():Plugin{return {name:'ic3-offline-shell',enforce:'post',generateBundle(_options,bundle){
 const names=Object.keys(bundle).filter(name=>name==='index.html'||name.startsWith('assets/')).sort();
 const index=bundle['index.html'];if(!index||index.type!=='asset')throw Error('Missing offline shell');
 const version=createHash('sha256').update(JSON.stringify(names)).update(String(index.source)).update(createOfflineWorker('__implementation__',['/index.html'])).digest('hex').slice(0,20);
 this.emitFile({type:'asset',fileName:'offline-worker.js',source:createOfflineWorker(version,names.map(name=>'/'+name))});
}};}