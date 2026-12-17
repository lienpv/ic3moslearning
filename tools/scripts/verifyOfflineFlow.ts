import fs from 'node:fs/promises';
import path from 'node:path';
import {createServer} from 'node:http';
import {createApi} from '../../supabase/functions/api/app';
import {proxyApi} from '../../apps/web/functions/api/[[path]].ts';
import {localTestPool} from '../../supabase/tests/api/helpers/testDb';
import type {ApiDb} from '../../supabase/functions/_shared/db';
const pool=localTestPool(),origin='http://localhost:5175',dist=path.resolve('apps/web/dist');let revision=0;
const db:ApiDb={async rpc<T>(name:string,args:Record<string,unknown>):Promise<T>{const keys=Object.keys(args);if(![name,...keys].every(key=>/^[a-z_]+$/.test(key)))throw Error('Invalid local RPC');return (await pool.query(`select public.${name}(${keys.map((key,index)=>key+'=>$'+(index+1)).join(',')}) as value`,keys.map(key=>args[key]!==null&&typeof args[key]==='object'?JSON.stringify(args[key]):args[key]))).rows[0].value;}};
const app=createApi({db,config:{appOrigin:origin,secretPepper:process.env.SECRET_PEPPER!,supabaseUrl:'http://localhost:65421',serviceRoleKey:'unused'}});
const server=createServer(async(req,res)=>{try{
 const url=new URL(req.url||'/',origin);
 if(url.pathname.startsWith('/api/')){const chunks:Buffer[]=[];let length=0;for await(const chunk of req){const bytes=Buffer.from(chunk);length+=bytes.length;if(length>2_000_000)throw Error('Test request too large');chunks.push(bytes);}const headers=new Headers();for(const [key,value] of Object.entries(req.headers))if(value)headers.set(key,Array.isArray(value)?value.join(','):value);
  const request=new Request(url,{method:req.method,headers,...(!['GET','HEAD'].includes(req.method||'GET')?{body:Buffer.concat(chunks).toString()}: {})});const response=await proxyApi(request,{API_ORIGIN:'http://127.0.0.1:65421',APP_ORIGIN:origin},(async(input:RequestInfo|URL,init?:RequestInit)=>{const target=new URL(String(input));target.pathname=target.pathname.replace(/^\/functions\/v1\/api/,'');return app.fetch(new Request(target,init));}) as typeof fetch);res.statusCode=response.status;response.headers.forEach((value,key)=>{if(key!=='set-cookie')res.setHeader(key,value);});if(response.headers.getSetCookie().length)res.setHeader('Set-Cookie',response.headers.getSetCookie());res.end(Buffer.from(await response.arrayBuffer()));return;}
 const filename=url.pathname==='/offline-worker.js'?'offline-worker.js':url.pathname.startsWith('/assets/')?decodeURIComponent(url.pathname.slice(1)):'index.html',absolute=path.resolve(dist,filename);if(!absolute.startsWith(dist+path.sep))throw Error('Invalid asset path');let bytes=await fs.readFile(absolute);if(filename==='offline-worker.js'){bytes=Buffer.concat([bytes,Buffer.from('\n// test revision '+revision)]);res.setHeader('Cache-Control','no-cache');}
 res.setHeader('Content-Type',filename.endsWith('.js')?'text/javascript':filename.endsWith('.css')?'text/css':filename.endsWith('.html')?'text/html':filename.endsWith('.woff2')?'font/woff2':'application/octet-stream');res.end(bytes);
}catch{res.statusCode=500;res.end('Local preview failed');}});
await new Promise<void>(resolve=>server.listen(5175,'127.0.0.1',resolve));
(globalThis as typeof globalThis&{__ic3OfflineUpdate?:()=>void}).__ic3OfflineUpdate=()=>{revision++;};
process.env.STUDY_PREVIEW_ORIGIN=origin;process.env.STUDY_FULL_OFFLINE='1';
try{await import('./verifyStudentFlow');}finally{await new Promise<void>(resolve=>server.close(()=>resolve()));await pool.end();}