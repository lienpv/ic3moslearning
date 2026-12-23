import {beforeAll,afterAll,it,expect} from 'vitest';
import {localTestPool} from '../api/helpers/testDb';
import {createApi} from '../../functions/api/app';
import type {ApiDb} from '../../functions/_shared/db';
import {hashSecret} from '../../functions/_shared/password';
const pool=localTestPool(),pepper=process.env.SECRET_PEPPER!;
const db:ApiDb={async rpc<T>(name:string,args:Record<string,unknown>):Promise<T>{
 if(!/^[a-z_]+$/.test(name)||Object.keys(args).some(k=>!/^p_[a-z_]+$/.test(k)))throw Error('Unsafe RPC identifier');
 const keys=Object.keys(args),r=await pool.query(`select public.${name}(${keys.map((k,i)=>`${k}=>$${i+1}`).join(',')}) as value`,keys.map(k=>args[k]!==null&&typeof args[k]==='object'?JSON.stringify(args[k]):args[k]));return r.rows[0].value;
}};
const origin='http://localhost:5173',app=createApi({db,config:{appOrigin:origin,secretPepper:pepper,supabaseUrl:'http://127.0.0.1:65421',serviceRoleKey:'not-used'}});
const send=(path:string,data:unknown,cookie?:string)=>app.request(path,{method:'POST',headers:{Origin:origin,'Content-Type':'application/json',...(cookie?{Cookie:cookie}:{})},body:JSON.stringify(data)});
let school:string,cls:string,student:string,teacherCookie:string,foreignCookie:string;
beforeAll(async()=>{
 school=(await pool.query("insert into public.schools(name) values('Synthetic student test') returning id")).rows[0].id;
 const hash=await hashSecret('temporary-test',pepper);const names=['teacher-'+crypto.randomUUID(),'other-'+crypto.randomUUID()];
 const teachers=[];for(const name of names)teachers.push((await pool.query("insert into public.users(school_id,username,password_hash,display_name,role,must_change_password) values($1,$2,$3,'Synthetic teacher','teacher',false) returning id",[school,name,hash])).rows[0].id);
 cls=(await pool.query("insert into public.classes(school_id,teacher_id,khoi,name,locked) values($1,$2,4,'4.TEST',false) returning id",[school,teachers[0]])).rows[0].id;
 student=crypto.randomUUID().replace(/^./,'a');await pool.query("insert into public.students(id,class_id,full_name,name_key,note,pin_hash) values($1,$2,'Học sinh thử','synthetic','PRIVATE_NOTE',$3)",[student,cls,await hashSecret('0012',pepper)]);
 teacherCookie=(await send('/api/auth/login',{username:names[0],password:'temporary-test'})).headers.get('set-cookie')!;
 foreignCookie=(await send('/api/auth/login',{username:names[1],password:'temporary-test'})).headers.get('set-cookie')!;
});
afterAll(async()=>{
 await pool.query('delete from public.app_sessions where user_id in(select id from public.users where school_id=$1) or student_id in(select s.id from public.students s join public.classes c on c.id=s.class_id where c.school_id=$1)',[school]);
 await pool.query('delete from public.attendance_sessions where class_id in(select id from public.classes where school_id=$1)',[school]);
 await pool.query('delete from public.resource_revisions where school_id=$1',[school]);await pool.query('delete from public.classes where school_id=$1',[school]);await pool.query('delete from public.users where school_id=$1',[school]);await pool.query('delete from public.schools where id=$1',[school]);await pool.end();
});
it('publishes names only and enforces the database rate limit before checking the correct PIN',async()=>{
 const roster=await app.request(`/api/public/classes/${cls}/students`);expect(roster.status).toBe(200);
 const rosterValue=await roster.json();expect(rosterValue.status).toBe('open');expect(rosterValue.students).toHaveLength(1);
 const value=JSON.stringify(rosterValue);expect(value).not.toMatch(/pinHash|pin_hash|note|PRIVATE_NOTE/i);expect(value).toContain('Học sinh thử');
 for(let n=0;n<5;n++)expect((await send('/api/student/login',{studentId:student,pin:'9999'})).status).toBe(401);
 expect((await send('/api/student/login',{studentId:student,pin:'0012'})).status).toBe(429);
 expect((await send('/api/student/login',{studentId:student.toUpperCase(),pin:'0012'})).status).toBe(429);
 await pool.query("update public.login_attempts set window_start=now()-interval '61 seconds' where subject=$1",['student:'+student]);
 const ok=await send('/api/student/login',{studentId:student,pin:'0012'});expect(ok.status).toBe(200);
 expect(await ok.json()).toEqual({fullName:'Học sinh thử',classId:cls});
 const cookie=ok.headers.get('set-cookie')!;expect((await app.request('/api/teacher/overview',{headers:{Cookie:cookie}})).status).toBe(403);
 expect((await send(`/api/classes/${cls}/pins/reset`,{studentIds:[student]},cookie)).status).toBe(403);
});
it('requires current attendance for locked classes in both the public roster and direct PIN login',async()=>{
 const target=crypto.randomUUID(),targetPin='8877',hash=await hashSecret(targetPin,pepper);
 const today=(await pool.query("select (now() at time zone 'Asia/Ho_Chi_Minh')::date as day")).rows[0].day;
 await pool.query("insert into public.students(id,class_id,full_name,name_key,pin_hash)values($1,$2,'Học sinh điểm danh','attendance-test',$3)",[target,cls,hash]);
 await pool.query('update public.classes set locked=true where id=$1',[cls]);
 let session='';
 try{
  const pending=await app.request(`/api/public/classes/${cls}/students`);
  expect(await pending.json()).toEqual({status:'chua',students:[],pinRequired:false});
  session=(await pool.query("insert into public.attendance_sessions(class_id,day,n,slot,periods,source,saved_at)values($1,$2,1,'S1',1,'web',clock_timestamp())returning id",[cls,today])).rows[0].id;
  expect((await send('/api/student/login',{studentId:target,pin:targetPin})).status).toBe(200);
  await pool.query("insert into public.attendance_marks(session_id,student_id,status)values($1,$2,'absent')",[session,target]);
  const roster=await(await app.request(`/api/public/classes/${cls}/students`)).json();
  expect(roster.status).toBe('open');expect(roster.students.some((row:{id:string})=>row.id===target)).toBe(false);
  expect((await send('/api/student/login',{studentId:target,pin:targetPin})).status).toBe(401);
  await pool.query('delete from public.attendance_marks where session_id=$1 and student_id=$2',[session,target]);
  const eligible=await(await app.request(`/api/public/classes/${cls}/students`)).json();
  expect(eligible.students.some((row:{id:string})=>row.id===target)).toBe(true);
  await pool.query("delete from public.login_attempts where subject=$1",['student:'+target]);
  expect((await send('/api/student/login',{studentId:target,pin:targetPin})).status).toBe(200);
 }finally{
  await pool.query('delete from public.app_sessions where student_id=$1',[target]);
  if(session)await pool.query('delete from public.attendance_sessions where id=$1',[session]);
  await pool.query('delete from public.students where id=$1',[target]);
  await pool.query('update public.classes set locked=false where id=$1',[cls]);
  await pool.query('delete from public.login_attempts where subject=$1',['student:'+target]);
 }
});
it('does not issue a session if the PIN was reset after password verification began',async()=>{
 await pool.query('update public.students set pin_hash=$1 where id=$2',[await hashSecret('0088',pepper),student]);
 await pool.query("update public.login_attempts set window_start=now()-interval '61 seconds' where subject=$1",['student:'+student]);
 const nextHash=await hashSecret('0066',pepper);
 const raceDb:ApiDb={async rpc<T>(name:string,args:Record<string,unknown>):Promise<T>{
  if(name==='auth_create_session'){
   await pool.query('update public.students set pin_hash=$1 where id=$2',[nextHash,student]);
   await pool.query('update public.app_sessions set revoked_at=now() where student_id=$1',[student]);
  }
  return db.rpc<T>(name,args);
 }};
 const raced=createApi({db:raceDb,config:{appOrigin:origin,secretPepper:pepper,supabaseUrl:'http://127.0.0.1:65421',serviceRoleKey:'not-used'}});
 const response=await raced.request('/api/student/login',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify({studentId:student,pin:'0088'})});
 expect(response.status).toBe(401);
 expect((await pool.query('select count(*)::int as n from public.app_sessions where student_id=$1 and revoked_at is null',[student])).rows[0].n).toBe(0);
});
it('allows only the owning teacher to reset selected PINs, and revokes old student sessions',async()=>{
 expect((await send(`/api/classes/${cls}/pins/reset`,{studentIds:[student]},foreignCookie)).status).toBe(403);
 expect((await send(`/api/classes/${cls}/pins/reset`,{},teacherCookie)).status).toBe(400);
 expect((await send(`/api/classes/${cls}/pins/reset`,{studentIds:[student,student.toUpperCase()]},teacherCookie)).status).toBe(400);
 const response=await send(`/api/classes/${cls}/pins/reset`,{studentIds:[student.toUpperCase()]},teacherCookie);expect(response.status).toBe(200);
 const [result]=await response.json();expect(result.pin).toMatch(/^\d{4}$/);expect(result.studentId).toBe(student);
 expect((await send('/api/student/login',{studentId:student,pin:result.pin})).status).toBe(200);
 const before=await pool.query('select count(*)::int as n from public.app_sessions where student_id=$1 and revoked_at is not null',[student]);expect(before.rows[0].n).toBeGreaterThan(0);
});
it('counts failed or pending logins, but releases the reservation of a successful login',async()=>{
 await pool.query('update public.students set pin_hash=$1 where id=$2',[await hashSecret('0077',pepper),student]);
 await pool.query("update public.login_attempts set window_start=now()-interval '61 seconds' where subject=$1",['student:'+student]);
 for(let n=0;n<7;n++){
  const response=await send('/api/student/login',{studentId:student,pin:'0077'});expect(response.status).toBe(200);
  await send('/api/auth/logout',{},response.headers.get('set-cookie')!);
 }
});

it('applies school and class settings independently and restores preferences after overrides',async()=>{
 const otherClass=(await pool.query("insert into public.classes(school_id,teacher_id,khoi,name,locked) select school_id,teacher_id,khoi,'4.SETTINGS',false from public.classes where id=$1 returning id",[cls])).rows[0].id;
 const set=(key:string,enabled:boolean,classId:string|null=null,cookie=teacherCookie)=>app.request('/api/teacher/settings',{
  method:'PUT',headers:{Origin:origin,Cookie:cookie,'Content-Type':'application/json'},body:JSON.stringify({key,enabled,classId})
 });
 const settings=async()=>await (await app.request('/api/teacher/settings',{headers:{Cookie:teacherCookie}})).json();
 const effective=async(id:string)=>(await settings()).classes.find((row:{id:string})=>row.id===id).effective;
 expect((await set('ai',true)).status).toBe(200);
 expect((await set('exam',true,cls)).status).toBe(200);
 expect(await effective(cls)).toEqual({pin:true,exam:true,ai:false});
 expect(await effective(otherClass)).toEqual({pin:true,exam:false,ai:true});
 expect((await set('ai',true,cls)).status).toBe(409);
 await set('exam',true);await set('exam',true);await set('exam',false);
 expect((await effective(cls)).exam).toBe(true);
 expect((await effective(otherClass)).ai).toBe(true);
 await set('exam',false,cls);expect((await effective(cls)).ai).toBe(true);
 await set('ai',false,cls);await set('ai',false);await set('ai',true);
 expect((await effective(cls)).ai).toBe(false);
 expect((await set('exam',false,cls,foreignCookie)).status).toBe(403);
 expect((await set('pin',false)).status).toBe(400);
 expect((await settings()).school).not.toHaveProperty('pin');
});

it('keeps teacher and student cookies independent in the same browser',async()=>{
 const classId=(await pool.query("insert into public.classes(school_id,teacher_id,khoi,name,locked,require_pin) select school_id,teacher_id,khoi,'4.TABS',true,false from public.classes where id=$1 returning id",[cls])).rows[0].id;
 const id=(await pool.query("insert into public.students(class_id,full_name,name_key)values($1,'Two tab student','two-tabs')returning id",[classId])).rows[0].id;
 await pool.query("insert into public.attendance_sessions(class_id,day,n,slot,periods,source,saved_at)values($1,(now() at time zone 'Asia/Ho_Chi_Minh')::date,1,'S1',1,'web',clock_timestamp())",[classId]);
 const login=await send('/api/student/login',{studentId:id});
 expect(login.status).toBe(200);
 const studentCookie=login.headers.get('set-cookie')!.split(';')[0];
 expect(studentCookie).toMatch(/^ic3_session=/);
 expect(teacherCookie).toMatch(/^ic3_teacher_session=/);
 const both=teacherCookie.split(';')[0]+'; '+studentCookie;
 const me=(role:string,cookie=both)=>app.request('/api/auth/me',{headers:{Cookie:cookie,'X-Session-Role':role}});
 expect((await(await me('teacher')).json()).kind).toBe('teacher');
 expect((await(await me('student')).json()).kind).toBe('student');
 expect((await app.request('/api/teacher/settings',{headers:{Cookie:both,'X-Session-Role':'student'}})).status).toBe(200);
 expect((await app.request('/api/student/runtime-config',{headers:{Cookie:both,'X-Session-Role':'teacher'}})).status).toBe(200);
 const out=await app.request('/api/auth/logout',{method:'POST',headers:{Origin:origin,Cookie:both,'X-Session-Role':'teacher'}});
 expect(out.status).toBe(204);
 expect(out.headers.get('set-cookie')).toContain('ic3_teacher_session=;');
 expect(out.headers.get('set-cookie')).not.toMatch(/(?:^|,\s*)ic3_session=/);
 expect((await me('teacher')).status).toBe(401);
 expect((await me('student')).status).toBe(200);
 const username=(await pool.query('select username from public.users where id=(select teacher_id from public.classes where id=$1)',[classId])).rows[0].username;
 const again=await send('/api/auth/login',{username,password:'temporary-test'});
 const next=again.headers.get('set-cookie')!.split(';')[0]+'; '+studentCookie;
 await app.request('/api/auth/logout',{method:'POST',headers:{Origin:origin,Cookie:next,'X-Session-Role':'student'}});
 expect((await me('teacher',next)).status).toBe(200);
 expect((await me('student',next)).status).toBe(401);
});

it('uses attendance mode as the single PIN policy and enforces both choices on direct login',async()=>{
 const username=(await pool.query('select username from public.users where id=(select teacher_id from public.classes where id=$1)',[cls])).rows[0].username;
 teacherCookie=(await send('/api/auth/login',{username,password:'temporary-test'})).headers.get('set-cookie')!;
 const modeClass=(await pool.query("insert into public.classes(school_id,teacher_id,khoi,name,locked,require_pin) select school_id,teacher_id,khoi,'4.MODE',false,false from public.classes where id=$1 returning id",[cls])).rows[0].id;
 await pool.query('update public.schools set require_pin=false where id=$1',[school]);
 const pinHash=await hashSecret('0025',pepper),present=(await pool.query("insert into public.students(class_id,full_name,name_key,pin_hash) values($1,'Mode present','mode-present',$2) returning id",[modeClass,pinHash])).rows[0].id,absent=(await pool.query("insert into public.students(class_id,full_name,name_key,pin_hash) values($1,'Mode absent','mode-absent',$2) returning id",[modeClass,pinHash])).rows[0].id;
 const roster=async()=>await(await app.request('/api/public/classes/'+modeClass+'/students')).json();
 const toggle=(locked:boolean,auth=teacherCookie)=>app.request('/api/teacher/classes/'+modeClass,{method:'PUT',headers:{Origin:origin,Cookie:auth,'Content-Type':'application/json'},body:JSON.stringify({locked})});
 expect((await roster()).pinRequired).toBe(true);
 expect((await send('/api/student/login',{studentId:present})).status).toBe(401);
 expect((await send('/api/student/login',{studentId:present,pin:'1111'})).status).toBe(401);
 expect((await send('/api/student/login',{studentId:present,pin:'0025'})).status).toBe(200);
 expect((await toggle(true,foreignCookie)).status).toBe(403);expect((await toggle(true)).status).toBe(204);
 expect(await roster()).toMatchObject({status:'chua',pinRequired:false,students:[]});
 expect((await send('/api/student/login',{studentId:present})).status).toBe(401);
 expect((await send('/api/student/login',{studentId:present,pin:'0025'})).status).toBe(401);
 const session=(await pool.query("insert into public.attendance_sessions(class_id,day,n,slot,periods,source,saved_at)values($1,(now() at time zone 'Asia/Ho_Chi_Minh')::date,1,'S1',1,'web',clock_timestamp())returning id",[modeClass])).rows[0].id;
 await pool.query("insert into public.attendance_marks(session_id,student_id,status)values($1,$2,'absent')",[session,absent]);
 expect((await roster()).students.map((student:{id:string})=>student.id)).toEqual([present]);
 expect((await send('/api/student/login',{studentId:absent})).status).toBe(401);
 const opened=await send('/api/student/login',{studentId:present});expect(opened.status).toBe(200);const cookie=opened.headers.get('set-cookie')!;
 expect((await app.request('/api/auth/me',{headers:{Cookie:cookie}})).status).toBe(200);
 expect((await toggle(false)).status).toBe(204);expect((await roster()).pinRequired).toBe(true);expect((await roster()).students).toHaveLength(2);
 expect((await app.request('/api/auth/me',{headers:{Cookie:cookie}})).status).toBe(401);
 expect((await app.request('/api/student/runtime-config',{headers:{Cookie:cookie}})).status).toBe(401);
 await pool.query('delete from public.login_attempts where subject=$1',['student:'+present]);
 expect((await send('/api/student/login',{studentId:present})).status).toBe(401);
 expect((await send('/api/student/login',{studentId:present,pin:'0025'})).status).toBe(200);
});
