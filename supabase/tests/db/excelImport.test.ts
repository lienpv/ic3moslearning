import {beforeAll,afterAll,it,expect} from 'vitest';
import {localTestPool} from '../api/helpers/testDb';
import {createApi} from '../../functions/api/app';
import type {ApiDb} from '../../functions/_shared/db';
import {randomToken,tokenHash} from '../../functions/_shared/session';
import {verifySecret} from '../../functions/_shared/password';
import {IMPORT_HEADERS} from '../../../packages/shared/src/excelImport';
const pool=localTestPool(),pepper=process.env.SECRET_PEPPER!;
const db:ApiDb={async rpc<T>(name:string,args:Record<string,unknown>):Promise<T>{
 if(!/^[a-z_]+$/.test(name))throw Error('Unsafe RPC');const keys=Object.keys(args);
 return (await pool.query(`select public.${name}(${keys.map((k,i)=>`${k}=>$${i+1}`).join(',')}) as value`,keys.map(k=>args[k]!==null&&typeof args[k]==='object'?JSON.stringify(args[k]):args[k]))).rows[0].value;
}};
const origin='http://localhost:5173',app=createApi({db,config:{appOrigin:origin,secretPepper:pepper,supabaseUrl:'http://127.0.0.1:65421',serviceRoleKey:'unused'}});
let school:string,teacher:string,cookie:string,foreignCookie:string,forcedCookie:string;
const workbook=()=>[
 {sheet:'LopHoc',data:[[...IMPORT_HEADERS.LopHoc],['4.XLS',4,'Lớp thử']]},
 {sheet:'HocSinh',data:[[...IMPORT_HEADERS.HocSinh],['4.XLS','001','Nguyễn An',''],['4.XLS','002','Nguyễn An','']]},
 {sheet:'BoDe',data:[[...IMPORT_HEADERS.BoDe],['DE1',4,'Thiết bị','Bàn phím','https://docs.google.com/forms/d/FORM_ID_12345/edit']]},
];
const send=(path:string,data:unknown,auth=cookie)=>app.request(path,{method:'POST',headers:{Origin:origin,'Content-Type':'application/json',Cookie:auth||''},body:JSON.stringify(data)});
const payload=()=>({sheets:workbook(),offset:0,requestId:crypto.randomUUID(),pins:['0012','0034']});
beforeAll(async()=>{
 school=(await pool.query("insert into public.schools(name) values('Synthetic Excel test') returning id")).rows[0].id;
 const cookies=[];
 for(let i=0;i<3;i++){
  const id=(await pool.query("insert into public.users(school_id,username,password_hash,display_name,role,must_change_password) values($1,$2,'unused','Synthetic','teacher',$3) returning id",[school,'excel-'+crypto.randomUUID(),i===2])).rows[0].id;
  if(i===0)teacher=id;const token=randomToken();await pool.query("insert into public.app_sessions(token_hash,kind,user_id,expires_at) values($1,'teacher',$2,now()+interval '1 hour')",[await tokenHash(token),id]);cookies.push('ic3_session='+token);
 }
 [cookie,foreignCookie,forcedCookie]=cookies;
});
afterAll(async()=>{
 await pool.query('delete from public.app_sessions where user_id in(select id from public.users where school_id=$1)',[school]);
 await pool.query('delete from public.resource_revisions where school_id=$1',[school]);
 await pool.query('delete from public.classes where school_id=$1',[school]);
 await pool.query('delete from public.topics where owner_id in(select id from public.users where school_id=$1)',[school]);
 await pool.query('delete from public.users where school_id=$1',[school]);await pool.query('delete from public.schools where id=$1',[school]);await pool.end();
});
it('previews without writing and denies unauthenticated or forced-password accounts',async()=>{
 expect((await send('/api/teacher/import/preview',{sheets:workbook()},'')).status).toBe(401);
 expect((await send('/api/teacher/import/preview',{sheets:workbook()},forcedCookie)).status).toBe(403);
 const response=await send('/api/teacher/import/preview',{sheets:workbook()});expect(response.status).toBe(200);
 expect(await response.json()).toMatchObject({issues:[],counts:{newStudents:2,newClasses:1,newTopics:1}});
 expect((await pool.query('select count(*)::int as n from public.classes where school_id=$1',[school])).rows[0].n).toBe(0);
});
it('commits, retries the same receipt concurrently, preserves PINs and keeps Forms unready',async()=>{
 const input=payload();const responses=await Promise.all([send('/api/teacher/import/commit',input),send('/api/teacher/import/commit',input)]);
 expect(responses.map(r=>r.status)).toEqual([200,200]);const results=await Promise.all(responses.map(r=>r.json()));expect(results[0]).toEqual(results[1]);
 expect(results[0].students.map((s:{created:boolean})=>s.created)).toEqual([true,true]);
 const before=(await pool.query('select s.* from public.students s join public.classes c on c.id=s.class_id where c.school_id=$1 order by external_id',[school])).rows;
 expect(before.map(s=>s.full_name)).toEqual(['Nguyễn An A','Nguyễn An B']);expect(await verifySecret('0012',before[0].pin_hash,pepper)).toBe(true);
 const changed={...input,pins:['9999','9999']};expect((await send('/api/teacher/import/commit',changed)).status).toBe(409);
 const again=await send('/api/teacher/import/commit',{...changed,requestId:crypto.randomUUID()});expect(again.status).toBe(200);expect((await again.json()).students.every((s:{created:boolean})=>!s.created)).toBe(true);
 const after=(await pool.query('select s.pin_hash from public.students s join public.classes c on c.id=s.class_id where c.school_id=$1 order by external_id',[school])).rows;expect(after.map(s=>s.pin_hash)).toEqual(before.map(s=>s.pin_hash));
 const topic=(await pool.query('select * from public.topics where owner_id=$1',[teacher])).rows[0];expect(topic).toMatchObject({ready:false,legacy_form_id:'FORM_ID_12345'});
 await pool.query('update public.topics set ready=true where id=$1',[topic.id]);
 expect((await send('/api/teacher/import/commit',{...input,requestId:crypto.randomUUID()})).status).toBe(200);
 expect((await pool.query('select ready from public.topics where id=$1',[topic.id])).rows[0].ready).toBe(true);
});
it('preserves existing name labels when a workbook is reordered and rejects identity/name collisions',async()=>{
 const input=payload();input.sheets[1].data.reverse();input.sheets[1].data.unshift(input.sheets[1].data.pop()!);
 const preview=await send('/api/teacher/import/preview',{sheets:input.sheets});expect(preview.status).toBe(200);expect((await preview.json()).issues).toEqual([]);
 expect((await send('/api/teacher/import/commit',input)).status).toBe(200);
 const bad=payload();bad.sheets[1].data[1][2]='Tên khác';
 const conflict=await send('/api/teacher/import/preview',{sheets:bad.sheets});expect((await conflict.json()).issues.length).toBeGreaterThan(0);
 expect((await send('/api/teacher/import/commit',bad)).status).toBe(409);
 const collision=payload();collision.sheets[1].data.push(['4.XLS','003','Nguyễn An A','']);collision.pins.push('0056');
 expect((await send('/api/teacher/import/commit',collision)).status).toBe(409);
});
it('blocks another teacher and invalid direct payloads, with no writes or secret disclosure',async()=>{
 const response=await send('/api/teacher/import/preview',{sheets:workbook()},foreignCookie);expect((await response.json()).issues.length).toBeGreaterThan(0);
 expect((await send('/api/teacher/import/commit',payload(),foreignCookie)).status).toBe(409);
 for(const input of [{...payload(),offset:-1},{...payload(),pins:['1']},{...payload(),requestId:'bad'},{sheets:[]}])expect((await send('/api/teacher/import/commit',input)).status).toBe(400);
 const preview=await send('/api/teacher/import/preview',{sheets:workbook()});expect(await preview.text()).not.toMatch(/pin_hash|password|ic3-pbkdf2/);
 const permissions=(await pool.query("select has_function_privilege('anon','public.teacher_import_context(text)','execute') as context,has_function_privilege('authenticated','public.teacher_import_workbook(text,text,text,jsonb,jsonb,jsonb)','execute') as write")).rows[0];expect(permissions).toEqual({context:false,write:false});
});
it('provides a private catalog and restricts imports to the feature selected on the server',async()=>{
 expect((await app.request('/api/teacher/catalog')).status).toBe(401);
 expect((await app.request('/api/teacher/catalog',{headers:{Cookie:forcedCookie}})).status).toBe(403);
 const response=await app.request('/api/teacher/catalog',{headers:{Cookie:cookie}});expect(response.status).toBe(200);const catalog=await response.json();
 expect(catalog.classes).toHaveLength(1);expect(catalog.students).toHaveLength(2);expect(JSON.stringify(catalog)).not.toMatch(/pin_hash|password|ic3-pbkdf2/);
 const other=await app.request('/api/teacher/catalog',{headers:{Cookie:foreignCookie}});const foreignCatalog=await other.json();expect({...foreignCatalog,topics:[]}).toEqual({actorId:expect.any(String),classes:[],students:[],topics:[]});expect(foreignCatalog.actorId).not.toBe(teacher);expect(foreignCatalog.topics.every((topic:{kind:string})=>topic.kind==='shared')).toBe(true);
 const input=payload();expect((await send('/api/teacher/import/commit',{...input,scope:'students'})).status).toBe(400);
 const studentsOnly=input.sheets.filter(s=>s.sheet==='HocSinh');const okay=await send('/api/teacher/import/preview',{scope:'students',sheets:studentsOnly});expect((await okay.json()).issues).toEqual([]);
 const wrongOwner=await send('/api/teacher/import/preview',{scope:'students',sheets:studentsOnly},foreignCookie);expect((await wrongOwner.json()).issues.length).toBeGreaterThan(0);
 expect((await send('/api/teacher/import/commit',{...input,scope:'students',sheets:studentsOnly,requestId:crypto.randomUUID()})).status).toBe(200);
 expect((await pool.query('select note from public.classes where school_id=$1',[school])).rows[0].note).toBe('Lớp thử');
});
