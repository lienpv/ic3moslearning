import {beforeAll,afterAll,it,expect} from 'vitest';
import {localTestPool} from '../api/helpers/testDb';
import {createApi} from '../../functions/api/app';
import type {ApiDb} from '../../functions/_shared/db';
import {randomToken,tokenHash} from '../../functions/_shared/session';
import {verifySecret} from '../../functions/_shared/password';
const pool=localTestPool(),pepper=process.env.SECRET_PEPPER!;
const db:ApiDb={async rpc<T>(name:string,args:Record<string,unknown>):Promise<T>{const keys=Object.keys(args);if(!/^[a-z_]+$/.test(name))throw Error('Unsafe RPC');return(await pool.query(`select public.${name}(${keys.map((k,i)=>`${k}=>$${i+1}`).join(',')}) as value`,keys.map(k=>args[k]!==null&&typeof args[k]==='object'?JSON.stringify(args[k]):args[k]))).rows[0].value;}};
const origin='http://localhost:5173',app=createApi({db,config:{appOrigin:origin,secretPepper:pepper,supabaseUrl:'http://127.0.0.1:65421',serviceRoleKey:'unused'}});
let school:string,teacher:string,cookie:string,otherCookie:string,forcedCookie:string,cls:string,target:string,student:string,pin:string;
const request=(method:string,path:string,body:unknown={},auth=cookie)=>app.request(path,{method,headers:{Origin:origin,Cookie:auth||'','Content-Type':'application/json'},...(method==='GET'?{}:{body:JSON.stringify(body)})});
beforeAll(async()=>{
 school=(await pool.query("insert into public.schools(name) values('Synthetic management test') returning id")).rows[0].id;
 const cookies=[];for(let i=0;i<3;i++){
  const id=(await pool.query("insert into public.users(school_id,username,password_hash,display_name,role,must_change_password) values($1,$2,'unused','Synthetic','teacher',$3) returning id",[school,'roster-'+crypto.randomUUID(),i===2])).rows[0].id;if(i===0)teacher=id;
  const token=randomToken();await pool.query("insert into public.app_sessions(token_hash,kind,user_id,expires_at) values($1,'teacher',$2,now()+interval '1 hour')",[await tokenHash(token),id]);cookies.push('ic3_session='+token);
 }[cookie,otherCookie,forcedCookie]=cookies;
});
afterAll(async()=>{
 if(school){await pool.query('delete from public.app_sessions where user_id in(select id from public.users where school_id=$1) or student_id in(select s.id from public.students s join public.classes c on c.id=s.class_id where c.school_id=$1)',[school]);await pool.query('delete from public.submissions where class_id in(select id from public.classes where school_id=$1)',[school]);await pool.query('delete from public.attendance_sessions where class_id in(select id from public.classes where school_id=$1)',[school]);await pool.query('delete from public.resource_revisions where school_id=$1',[school]);await pool.query('delete from public.classes where school_id=$1',[school]);await pool.query('delete from public.topics where owner_id in(select id from public.users where school_id=$1)',[school]);await pool.query('delete from public.users where school_id=$1',[school]);await pool.query('delete from public.schools where id=$1',[school]);}await pool.end();
});
it('creates/updates classes, retries creation and rejects duplicate names, foreign writes and invalid input',async()=>{
 expect((await request('POST','/api/teacher/classes',{name:'4.G3469',khoi:4},'')).status).toBe(401);
 expect((await request('POST','/api/teacher/classes',{name:'4.G3469',khoi:4},forcedCookie)).status).toBe(403);
 const body={name:'4.G3469',khoi:4,note:'Lớp ghép',requestId:crypto.randomUUID()};const created=await request('POST','/api/teacher/classes',body);expect(created.status).toBe(201);cls=(await created.json()).id;
 expect((await (await request('POST','/api/teacher/classes',body)).json()).id).toBe(cls);
 expect((await request('POST','/api/teacher/classes',{...body,requestId:crypto.randomUUID()})).status).toBe(409);
 expect((await request('PUT','/api/teacher/classes/'+cls,{note:'Sai'},otherCookie)).status).toBe(403);
 expect((await request('PUT','/api/teacher/classes/'+cls,{name:'4/6'})).status).toBe(400);
 expect((await request('PUT','/api/teacher/classes/'+cls,{note:'Đã sửa',locked:false})).status).toBe(204);
 target=(await (await request('POST','/api/teacher/classes',{name:'4.DICH',khoi:4,locked:false})).json()).id;
});
it('adds duplicate names in source order with stable IDs/PINs across later additions and retries',async()=>{
 const body={text:'Nguyễn An ; Ghép 3\n\nNguyễn An\nTrần Bình ; a ; b',requestId:crypto.randomUUID()};const response=await request('POST',`/api/teacher/classes/${cls}/students`,body);expect(response.status).toBe(201);const first=await response.json();expect(first.added.map((s:{fullName:string})=>s.fullName)).toEqual(['Nguyễn An A','Nguyễn An B','Trần Bình']);expect(first.skipped).toHaveLength(1);
 const again=await request('POST',`/api/teacher/classes/${cls}/students`,body);expect(await again.json()).toEqual(first);student=first.added[0].id;pin=first.added[0].pin;
 expect(await verifySecret(pin,(await pool.query('select pin_hash from public.students where id=$1',[student])).rows[0].pin_hash,pepper)).toBe(true);
 const next=await request('POST',`/api/teacher/classes/${cls}/students`,{text:'Nguyễn An'});expect((await next.json()).added[0].fullName).toBe('Nguyễn An C');
 const roster=await request('GET',`/api/teacher/classes/${cls}/students`);expect(roster.status).toBe(200);const text=await roster.text();expect(text).not.toMatch(/pinHash|pin_hash|ic3-pbkdf2/);expect(text).toContain('a ; b');
 expect((await pool.query('select full_name from public.students where id=$1',[student])).rows[0].full_name).toBe('Nguyễn An A');
});
it('edits one student without changing its PIN and resets only that student with a different PIN',async()=>{
 expect((await request('PUT','/api/teacher/students/'+student,{note:'Sai'},otherCookie)).status).toBe(403);
 const old=(await pool.query('select id,pin_hash from public.students where class_id=$1 order by id',[cls])).rows;
 expect((await request('PUT','/api/teacher/students/'+student,{fullName:'Nguyễn An A',note:'Ghi chú mới'})).status).toBe(204);
 const body={requestId:crypto.randomUUID()};const reset=await request('POST',`/api/teacher/students/${student}/pin/reset`,body);expect(reset.status).toBe(200);const result=await reset.json();expect(result.pin).toMatch(/^\d{4}$/);expect(result.pin).not.toBe(pin);
 expect(await (await request('POST',`/api/teacher/students/${student}/pin/reset`,body)).json()).toEqual(result);
 const after=(await pool.query('select id,pin_hash from public.students where class_id=$1 order by id',[cls])).rows;for(const row of old)if(row.id!==student)expect(after.find(a=>a.id===row.id).pin_hash).toBe(row.pin_hash);
 expect((await request('POST','/api/student/login',{studentId:student,pin})).status).toBe(401);expect((await request('POST','/api/student/login',{studentId:student,pin:result.pin})).status).toBe(200);
});
it('blocks deleting history and keeps transfer features deferred',async()=>{
 const topic='test-'+crypto.randomUUID();await pool.query("insert into public.topics(id,khoi,chude,test,kind,owner_id) values($1,4,'Test','Test','teacher',$2)",[topic,teacher]);
 await pool.query("insert into public.submissions(student_id,class_id,topic_id,day,score) values($1,$2,$3,current_date,0)",[student,cls,topic]);
 expect((await request('DELETE','/api/teacher/students/'+student)).status).toBe(409);expect((await request('DELETE','/api/teacher/classes/'+cls)).status).toBe(409);
 expect((await request('POST',`/api/teacher/students/${student}/move`,{classId:target})).status).toBe(404);
 expect((await pool.query('select count(*)::int n from public.submissions where student_id=$1',[student])).rows[0].n).toBe(1);
});
it('blocks deletion of a class with attendance and deletes unused students/classes with session cleanup',async()=>{
 const empty=(await (await request('POST','/api/teacher/classes',{name:'3.XOA',khoi:3})).json()).id;
 const session=(await pool.query("insert into public.attendance_sessions(class_id,day,n,periods,source,saved_at) values($1,current_date,1,1,'web',now()) returning id",[empty])).rows[0].id;
 expect((await request('DELETE','/api/teacher/classes/'+empty)).status).toBe(409);await pool.query('delete from public.attendance_sessions where id=$1',[session]);expect((await request('DELETE','/api/teacher/classes/'+empty)).status).toBe(204);
 const unused=(await pool.query('select id from public.students where class_id=$1 and id<>$2 limit 1',[cls,student])).rows[0].id;expect((await request('DELETE','/api/teacher/students/'+unused)).status).toBe(204);
});
it('protects attendance history, locks out existing sessions and denies direct public RPC access',async()=>{
 const protectedStudent=(await pool.query('select id from public.students where class_id=$1 and id<>$2 limit 1',[cls,student])).rows[0].id;
 const session=(await pool.query("insert into public.attendance_sessions(class_id,day,n,periods,source,saved_at) values($1,current_date,1,1,'web',now()) returning id",[cls])).rows[0].id;
 await pool.query("insert into public.attendance_marks(session_id,student_id,status) values($1,$2,'unknown')",[session,protectedStudent]);
 expect((await request('DELETE','/api/teacher/students/'+protectedStudent)).status).toBe(409);
 const present=await (await request('POST',`/api/teacher/classes/${cls}/students`,{text:'Học sinh có mặt'})).json();const presentId=present.added[0].id;
 expect((await pool.query('select count(*)::int n from public.attendance_marks where student_id=$1',[presentId])).rows[0].n).toBe(0);
 expect((await request('DELETE','/api/teacher/students/'+presentId)).status).toBe(409);
 expect((await request('PUT','/api/teacher/classes/'+cls,{locked:true})).status).toBe(204);
 expect((await pool.query('select count(*)::int n from public.app_sessions where student_id=$1 and revoked_at is null',[student])).rows[0].n).toBe(0);
 const privileges=(await pool.query("select has_function_privilege('anon','public.teacher_roster_context(text,text,text,uuid,uuid)','execute') as read,has_function_privilege('authenticated','public.teacher_roster_write(text,text,text,text,jsonb)','execute') as write,(select bool_and(relrowsecurity) from pg_class where oid in('public.enrollment_periods'::regclass,'public.attendance_sessions'::regclass,'public.attendance_marks'::regclass)) as rls")).rows[0];expect(privileges).toEqual({read:false,write:false,rls:true});
});

it('creates enrollment on the attendance day and cannot replay it over later enrollment edits',async()=>{
 const body={text:'Synthetic attendance date',enrolledOn:'2026-10-05',requestId:crypto.randomUUID()};const first=await request('POST',`/api/teacher/classes/${cls}/students`,body);expect(first.status).toBe(201);const result=await first.json(),id=result.added[0].id;
 expect((await pool.query("select from_date::text from public.enrollment_periods where student_id=$1",[id])).rows.map(row=>row.from_date)).toEqual(['2026-10-05']);
 await pool.query("update public.enrollment_periods set off_date='2026-10-10' where student_id=$1",[id]);
 const replay=await request('POST',`/api/teacher/classes/${cls}/students`,body);expect(await replay.json()).toEqual(result);
 expect((await pool.query('select off_date::text from public.enrollment_periods where student_id=$1',[id])).rows[0].off_date).toBe('2026-10-10');
 expect((await request('POST',`/api/teacher/classes/${cls}/students`,{...body,enrolledOn:'2026-10-06'})).status).toBe(409);
 for(const enrolledOn of ['2026-02-30','not-a-date','',null,123])expect((await request('POST',`/api/teacher/classes/${cls}/students`,{text:'Invalid date',enrolledOn})).status).toBe(400);
 expect((await request('POST',`/api/teacher/classes/${cls}/students`,{...body,requestId:crypto.randomUUID()},otherCookie)).status).toBe(403);
});
