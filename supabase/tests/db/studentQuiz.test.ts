import {beforeAll,afterAll,it,expect} from 'vitest';
import {localTestPool} from '../api/helpers/testDb';
import {createApi} from '../../functions/api/app';
import type {ApiDb} from '../../functions/_shared/db';
import {randomToken,tokenHash} from '../../functions/_shared/session';
const pool=localTestPool();
const db:ApiDb={async rpc<T>(name:string,args:Record<string,unknown>):Promise<T>{if(!/^[a-z_]+$/.test(name))throw Error('Unsafe RPC');const keys=Object.keys(args);return(await pool.query(`select public.${name}(${keys.map((k,i)=>`${k}=>$${i+1}`).join(',')}) as value`,keys.map(k=>args[k]!==null&&typeof args[k]==='object'?JSON.stringify(args[k]):args[k]))).rows[0].value;}};
const origin='http://localhost:5173',app=createApi({db,config:{appOrigin:origin,secretPepper:process.env.SECRET_PEPPER!,supabaseUrl:'http://127.0.0.1:65421',serviceRoleKey:'unused'}});
let school:string,teacher:string,cls:string,student:string,cookie:string,otherCookie:string,teacherCookie:string,topic:string,secondTopic:string,wrongGrade:string,question:string,optional:string,grid:string;
const call=(method:string,path:string,data:unknown={},auth=cookie)=>app.request(path,{method,headers:{Origin:origin,Cookie:auth||'','Content-Type':'application/json'},...(method==='GET'?{}:{body:JSON.stringify(data)})});
const start=(id=topic,data:unknown={})=>call('POST',`/api/student/topics/${id}/start`,data);
const complete=()=>({[question]:[0],[optional]:[],[grid]:[1,0]});
beforeAll(async()=>{
 school=(await pool.query("insert into public.schools(name) values('Synthetic quiz test') returning id")).rows[0].id;
 teacher=(await pool.query("insert into public.users(school_id,username,password_hash,display_name,role,must_change_password) values($1,$2,'unused','Synthetic teacher','teacher',false) returning id",[school,'quiz-'+crypto.randomUUID()])).rows[0].id;
 cls=(await pool.query("insert into public.classes(school_id,teacher_id,khoi,name,locked) values($1,$2,4,'4.QUIZ',false) returning id",[school,teacher])).rows[0].id;
 const students=[];for(let i=0;i<2;i++)students.push((await pool.query('insert into public.students(class_id,full_name,name_key) values($1,$2,$3) returning id',[cls,'Synthetic student '+i,'quiz-'+i])).rows[0].id);student=students[0];
 const cookies=[];for(const id of students){const token=randomToken();await pool.query("insert into public.app_sessions(token_hash,kind,student_id,expires_at) values($1,'student',$2,now()+interval '1 hour')",[await tokenHash(token),id]);cookies.push('ic3_session='+token);}[cookie,otherCookie]=cookies;
 const token=randomToken();await pool.query("insert into public.app_sessions(token_hash,kind,user_id,expires_at) values($1,'teacher',$2,now()+interval '1 hour')",[await tokenHash(token),teacher]);teacherCookie='ic3_session='+token;
 const ids=[];for(const grade of [4,4,5]){const id='quiz-'+crypto.randomUUID();await pool.query("insert into public.topics(id,khoi,chude,test,kind,owner_id,ready) values($1,$2,'Test','Bài thử','teacher',$3,true)",[id,grade,teacher]);ids.push(id);}[topic,secondTopic,wrongGrade]=ids;
 for(const id of ids){
  const rows=(await pool.query("insert into public.questions(topic_id,position,qtype,body,options,answer,points,required) values($1,0,'mc','Câu bắt buộc',$2,'[0]',30,true),($1,1,'cb','Câu tùy chọn',$2,'[0,1]',20,false) returning id,position",[id,JSON.stringify([{text:'Đúng'},{text:'Sai'}])])).rows;
  const g=(await pool.query("insert into public.questions(topic_id,position,qtype,body,options,rows,answer,points,required) values($1,2,'grid','Ghép đúng',$2,$3,'[]',50,true) returning id",[id,JSON.stringify([{text:'Cột A'},{text:'Cột B'}]),JSON.stringify([{text:'Dòng 1',correct:'Cột B',points:25},{text:'Dòng 2',correct:'Cột A',points:25}])])).rows[0].id;
  if(id===topic){question=rows.find(r=>r.position===0)!.id;optional=rows.find(r=>r.position===1)!.id;grid=g;}
 }
 await pool.query("insert into public.assignments(class_id,day,task_no,items)values($1,(clock_timestamp()at time zone 'Asia/Ho_Chi_Minh')::date,1,$2)",[cls,JSON.stringify([topic,secondTopic].map(topicId=>({topicId,times:20,thr:900})))]);
});
afterAll(async()=>{
 if(school){await pool.query('delete from public.submissions where class_id=$1',[cls]);
  if((await pool.query("select to_regclass('public.attempts') as t")).rows[0].t)await pool.query('delete from public.attempts where class_id=$1',[cls]);
  if((await pool.query("select to_regclass('public.topic_versions') as t")).rows[0].t)await pool.query('delete from public.topic_versions where topic_id in(select id from public.topics where owner_id=$1)',[teacher]);
  await pool.query('delete from public.app_sessions where user_id=$1 or student_id in(select id from public.students where class_id=$2)',[teacher,cls]);await pool.query('delete from public.resource_revisions where school_id=$1',[school]);await pool.query('delete from public.classes where id=$1',[cls]);await pool.query('delete from public.topics where owner_id=$1',[teacher]);await pool.query('delete from public.users where id=$1',[teacher]);await pool.query('delete from public.schools where id=$1',[school]);}await pool.end();
});
it('lists authorized topics and starts/resumes an immutable snapshot without leaking grading material',async()=>{
 expect((await call('GET','/api/student/topics',{},'')).status).toBe(401);expect((await call('GET','/api/student/topics',{},teacherCookie)).status).toBe(403);
 const list=await call('GET','/api/student/topics');expect(list.status).toBe(200);expect((await list.json()).some((t:{id:string})=>t.id===wrongGrade)).toBe(false);
 const first=await start();expect(first.status).toBe(200);const body=await first.json();expect(body).toMatchObject({status:'active',answers:{},questions:expect.any(Array)});expect(body.questions).toHaveLength(3);expect(body.questions[1].required).toBe(false);
 expect(JSON.stringify(body)).not.toMatch(/"(?:correct|answer|points|contentHash)"/);expect(Date.parse(body.expiresAt)).toBeGreaterThan(Date.parse(body.now));
 const resumed=await (await start()).json();expect(resumed.attemptId).toBe(body.attemptId);expect(resumed.seed).toBe(body.seed);
 await pool.query("update public.questions set body='Đã đổi',answer='[1]',points=80 where id=$1",[question]);
 expect((await (await start()).json()).questions[0].body).toBe('Câu bắt buộc');
 expect((await start(wrongGrade)).status).toBe(404);
 await pool.query("update public.questions set body='Câu bắt buộc',answer='[0]',points=30 where id=$1",[question]);
});
it('starts fresh exactly once per request, sequences drafts and keeps topics/owners isolated',async()=>{
 const req={fresh:true,requestId:crypto.randomUUID()},a=await(await start(topic,req)).json(),replay=await(await start(topic,req)).json();expect(replay.attemptId).toBe(a.attemptId);
 const second=await(await start(secondTopic)).json();expect(second.attemptId).not.toBe(a.attemptId);
 expect((await call('PUT',`/api/student/drafts/${topic}`,{attemptId:a.attemptId,seq:2,answers:{[question]:[0]}})).status).toBe(204);
 expect((await call('PUT',`/api/student/drafts/${topic}`,{attemptId:a.attemptId,seq:1,answers:{[question]:[1]}})).status).toBe(409);
 expect((await call('PUT',`/api/student/drafts/${topic}`,{attemptId:a.attemptId,seq:2,answers:{[question]:[0]}})).status).toBe(204);
 expect((await call('PUT',`/api/student/drafts/${topic}`,{attemptId:a.attemptId,seq:2,answers:{[question]:[1]}})).status).toBe(409);
 expect((await(await start()).json()).answers[question]).toEqual([0]);expect((await(await start(secondTopic)).json()).answers).toEqual({});
 expect((await call('PUT',`/api/student/drafts/${topic}`,{attemptId:a.attemptId,seq:3,answers:{}},otherCookie)).status).toBe(403);
 const fresh=await(await start(topic,{fresh:true})).json();expect(fresh.attemptId).not.toBe(a.attemptId);
 expect((await call('PUT',`/api/student/drafts/${topic}`,{attemptId:a.attemptId,seq:3,answers:{}})).status).toBe(409);
});
it('blocks malformed/unready/unsupported questions before creating an attempt',async()=>{
 await pool.query("update public.questions set answer='[]' where topic_id=$1 and qtype='mc'",[secondTopic]);
 const count=async()=>(await pool.query('select count(*)::int n from public.attempts where student_id=$1 and topic_id=$2',[student,secondTopic])).rows[0].n;
 const before=await count();expect((await start(secondTopic,{fresh:true})).status).toBe(409);expect(await count()).toBe(before);
 await pool.query("update public.questions set answer='[0]',qtype='hot' where topic_id=$1 and position=0",[secondTopic]);expect((await start(secondTopic,{fresh:true})).status).toBe(409);expect(await count()).toBe(before);
 await pool.query("update public.questions set qtype='mc' where topic_id=$1 and position=0",[secondTopic]);
});
it('rejects incomplete required answers and commits a concurrent submit exactly once using the snapshot',async()=>{
 const attempt=await(await start(topic,{fresh:true})).json();
 expect((await call('POST','/api/student/attempts',{attemptId:attempt.attemptId,topicId:topic,answers:{}})).status).toBe(400);
 expect((await call('POST','/api/student/attempts',{attemptId:attempt.attemptId,topicId:topic,answers:{...complete(),extra:[0]}})).status).toBe(400);
 await pool.query("update public.questions set answer='[1]',points=500 where id=$1",[question]);
 const input={attemptId:attempt.attemptId,topicId:topic,answers:complete(),score:1000,threshold:0};const responses=await Promise.all([call('POST','/api/student/attempts',input),call('POST','/api/student/attempts',input)]);expect(responses.map(r=>r.status)).toEqual([200,200]);const results=await Promise.all(responses.map(r=>r.json()));expect(results[0]).toEqual(results[1]);expect(results[0]).toMatchObject({score:800,max:1000,passed:false,threshold:900});
 expect((await pool.query('select count(*)::int n from public.submissions where attempt_id=$1',[attempt.attemptId])).rows[0].n).toBe(1);
 expect((await call('POST','/api/student/attempts',input,otherCookie)).status).toBe(403);
 await pool.query("update public.questions set answer='[0]',points=30 where id=$1",[question]);
});
it('enforces strict server deadlines, replays committed results after expiry and never carries a draft into a new day',async()=>{
 const done=(await pool.query("select id from public.attempts where student_id=$1 and topic_id=$2 and status='done' order by created_at desc limit 1",[student,topic])).rows[0].id;
 await pool.query("update public.attempts set expires_at=clock_timestamp()-interval '1 second' where id=$1",[done]);expect((await call('POST','/api/student/attempts',{attemptId:done,topicId:topic,answers:{}})).status).toBe(200);
 const active=await(await start(topic,{fresh:true})).json();await call('PUT',`/api/student/drafts/${topic}`,{attemptId:active.attemptId,seq:1,answers:{[question]:[0]}});
 await pool.query('update public.attempts set expires_at=clock_timestamp() where id=$1',[active.attemptId]);
 expect((await call('PUT',`/api/student/drafts/${topic}`,{attemptId:active.attemptId,seq:2,answers:{}})).status).toBe(410);
 expect((await call('POST','/api/student/attempts',{attemptId:active.attemptId,topicId:topic,answers:complete()})).status).toBe(410);
 const next=await(await start()).json();expect(next.attemptId).not.toBe(active.attemptId);expect(next.answers).toEqual({});
});
it('rechecks permissions/deadline at commit and keeps attempt/version tables private',async()=>{
 const active=await(await start(topic,{fresh:true})).json();
 const raced=createApi({config:{appOrigin:origin,secretPepper:process.env.SECRET_PEPPER!,supabaseUrl:'http://127.0.0.1:65421',serviceRoleKey:'unused'},db:{async rpc<T>(name:string,args:Record<string,unknown>){if(name==='student_submit')await pool.query('update public.attempts set expires_at=clock_timestamp() where id=$1',[active.attemptId]);return db.rpc<T>(name,args);}}});
 const response=await raced.request('/api/student/attempts',{method:'POST',headers:{Origin:origin,Cookie:cookie,'Content-Type':'application/json'},body:JSON.stringify({attemptId:active.attemptId,topicId:topic,answers:complete()})});expect(response.status).toBe(410);
 expect((await pool.query('select count(*)::int n from public.submissions where attempt_id=$1',[active.attemptId])).rows[0].n).toBe(0);
 const permissions=(await pool.query("select has_function_privilege('anon','public.student_start(text,text,boolean,uuid,text)','execute') as start,has_table_privilege('authenticated','public.topic_versions','select') as versions")).rows[0];expect(permissions).toEqual({start:false,versions:false});
});
it('revalidates authorization after waiting for locks on start, draft and submit',async()=>{
 for(const operation of ['start','draft','submit']){
  const current=await(await start(topic,{fresh:true})).json(),locker=await pool.connect();await locker.query('begin');
  try{
   if(operation==='start')await locker.query('select pg_advisory_xact_lock(hashtextextended($1,0))',['attempt:'+student+':'+topic]);else await locker.query('select id from public.attempts where id=$1 for update',[current.attemptId]);
   const pending=operation==='start'?start(topic):operation==='draft'?call('PUT',`/api/student/drafts/${topic}`,{attemptId:current.attemptId,seq:1,answers:{[question]:[0]}}):call('POST','/api/student/attempts',{attemptId:current.attemptId,topicId:topic,answers:complete()});
   let blocked=false;for(let i=0;i<100;i++){const r=await pool.query("select exists(select 1 from pg_stat_activity where datname=current_database() and query like $1 and wait_event_type='Lock' and pid<>pg_backend_pid()) as waiting",['select public.student_'+operation+'(%']);if(r.rows[0].waiting){blocked=true;break;}await new Promise(resolve=>setTimeout(resolve,10));}expect(blocked).toBe(true);
   await pool.query('update public.classes set locked=true where id=$1',[cls]);await pool.query('update public.app_sessions set revoked_at=clock_timestamp() where student_id=$1',[student]);await locker.query('rollback');
   expect([401,403]).toContain((await pending).status);expect((await pool.query('select count(*)::int n from public.submissions where attempt_id=$1',[current.attemptId])).rows[0].n).toBe(0);
  }finally{await locker.query('rollback');locker.release();await pool.query('update public.classes set locked=false where id=$1',[cls]);await pool.query('update public.app_sessions set revoked_at=null where student_id=$1',[student]);}
 }
});
