import {expect,it,vi} from 'vitest';
import {createApi} from '../../functions/api/app';

const origin='https://school.example',actor='a6ea3f53-5fc0-4224-a88a-09d586bf7a20';
const jpeg=new Uint8Array([0xff,0xd8,0xff,0xd9]);
function setup(allowed=true,kind:'teacher'|'student'='teacher'){
 const calls:{name:string;args:Record<string,unknown>}[]=[],storage=vi.fn(async(input:RequestInfo|URL)=>String(input).includes('/object/sign/')
  ?new Response(JSON.stringify({signedURL:'/object/sign/ic3-quiz-media/teacher/'+actor+'/'+ 'a'.repeat(64)+'?token=short'}),{status:200,headers:{'Content-Type':'application/json'}})
  :new Response(null,{status:200}));
 const app=createApi({db:{async rpc<T>(name:string,args:Record<string,unknown>):Promise<T>{calls.push({name,args});if(name==='auth_session')return{kind,id:actor,schoolId:'school',mustChangePassword:false} as T;if(name==='teacher_media_allowed'||name==='student_media_allowed')return allowed as T;throw Error('Unexpected RPC '+name);}},config:{appOrigin:origin,supabaseUrl:'https://db.example',serviceRoleKey:'service-key',secretPepper:'x'.repeat(40)},formsFetch:storage as typeof fetch});
 return {app,calls,storage};
}

it('stores one magic-checked upload at a stable content-addressed path and signs only permitted reads',async()=>{
 const {app,calls,storage}=setup(),form=new FormData();form.append('file',new File([jpeg],'picture.jpg',{type:'image/jpeg'}));
 const uploaded=await app.request(origin+'/api/teacher/images',{method:'POST',headers:{Origin:origin,Cookie:'ic3_session='+'e'.repeat(64)},body:form});
 expect(uploaded.status).toBe(201);const {path}=await uploaded.json() as {path:string};
 expect(path).toMatch(new RegExp('^teacher/'+actor+'/[a-f0-9]{64}$'));expect(storage).toHaveBeenCalledOnce();
 expect(calls.at(-1)).toMatchObject({name:'teacher_media_allowed',args:{p_actor_id:actor,p_path:path}});
 const signed=await app.request(origin+'/api/teacher/images?path='+encodeURIComponent(path),{headers:{Cookie:'ic3_session='+'e'.repeat(64)}});
 expect(signed.status).toBe(200);expect((await signed.json()).url).toContain('token=short');
});

it('rejects spoofed MIME, multiple files and uploads above 2 MB',async()=>{
 const {app,storage}=setup();
 const spoof=new FormData();spoof.append('file',new File([jpeg],'picture.png',{type:'text/plain'}));
 expect((await app.request(origin+'/api/teacher/images',{method:'POST',headers:{Origin:origin,Cookie:'ic3_session='+'f'.repeat(64)},body:spoof})).status).toBe(400);
 const multiple=new FormData();multiple.append('file',new File([jpeg],'one.jpg',{type:'image/jpeg'}));multiple.append('file',new File([jpeg],'two.jpg',{type:'image/jpeg'}));
 expect((await app.request(origin+'/api/teacher/images',{method:'POST',headers:{Origin:origin,Cookie:'ic3_session='+'f'.repeat(64)},body:multiple})).status).toBe(400);
 const large=new FormData();large.append('file',new File([new Uint8Array(2*1024*1024+1)],'large.jpg',{type:'image/jpeg'}));
 expect((await app.request(origin+'/api/teacher/images',{method:'POST',headers:{Origin:origin,Cookie:'ic3_session='+'f'.repeat(64)},body:large})).status).toBe(413);expect(storage).not.toHaveBeenCalled();
});

it('does not sign paths that the actor is not allowed to read and supports authorized student attempts',async()=>{
 const path='teacher/'+actor+'/'+ 'a'.repeat(64),denied=setup(false),url=origin+'/api/teacher/images?path='+encodeURIComponent(path);
 expect((await denied.app.request(url,{headers:{Cookie:'ic3_session='+'1'.repeat(64)}})).status).toBe(404);expect(denied.storage).not.toHaveBeenCalled();
 const student=setup(true,'student'),versionId='b6ea3f53-5fc0-4224-a88a-09d586bf7a20',response=await student.app.request(url.replace('/teacher/images','/student/images')+'&versionId='+versionId,{headers:{Cookie:'ic3_session='+'2'.repeat(64),'X-Study-Owner':'school/'+actor}});
 expect(response.status).toBe(200);expect(student.calls.at(-1)).toMatchObject({name:'student_media_allowed',args:{p_version_id:versionId,p_path:path}});
 expect((await student.app.request(url,{headers:{Cookie:'ic3_session='+'2'.repeat(64)}})).status).toBe(403);
 expect((await student.app.request(url.replace('/teacher/images','/student/images')+'&versionId='+versionId,{headers:{Cookie:'ic3_session='+'2'.repeat(64),'X-Study-Owner':'school/other'}})).status).toBe(401);
});

it('stops oversized multipart input even without a Content-Length header',async()=>{
 const {app,storage}=setup();let pulls=0,cancelled=false;
 const body=new ReadableStream({pull(controller){pulls++;controller.enqueue(new Uint8Array(65536));if(pulls===40)controller.close();},cancel(){cancelled=true;}});
 const response=await app.request(new Request(origin+'/api/teacher/images',{method:'POST',headers:{Origin:origin,Cookie:'ic3_session='+'e'.repeat(64),'Content-Type':'multipart/form-data; boundary=test'},body,duplex:'half'} as RequestInit));
 expect(response.status).toBe(413);expect(cancelled).toBe(true);expect(pulls).toBeLessThan(40);expect(storage).not.toHaveBeenCalled();
});
