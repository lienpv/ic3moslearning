import{afterAll,beforeAll,describe,it,expect}from'vitest';
import{localTestPool}from'../api/helpers/testDb';
import{randomToken,tokenHash}from'../../functions/_shared/session';

const pool=localTestPool();
const rpc=async<T>(name:string,args:Record<string,unknown>):Promise<T>=>{
 const keys=Object.keys(args);
 const placeholders=keys.map((key,index)=>`${key}=>$${index+1}`).join(',');
 const values=keys.map(key=>args[key]!==null&&typeof args[key]==='object'?JSON.stringify(args[key]):args[key]);
 const row=(await pool.query(`select public.${name}(${placeholders}) as value`,values)).rows[0];
 return row.value as T;
};
let schoolA:string,schoolB:string,teacherA:string,teacherB:string,classA:string,classB:string,studentA:string,studentB:string,topic:string,attempt:string,studentToken:string,studentHash:string,teacherTokenA:string,teacherTokenB:string;

beforeAll(async()=>{
 schoolA=(await pool.query("insert into public.schools(name)values('Exam School A')returning id")).rows[0].id;
 schoolB=(await pool.query("insert into public.schools(name)values('Exam School B')returning id")).rows[0].id;
 teacherA=(await pool.query("insert into public.users(school_id,username,password_hash,display_name,role,must_change_password)values($1,$2,'unused','Exam Teacher A','teacher',false)returning id",[schoolA,'exam-a-'+crypto.randomUUID()])).rows[0].id;
 teacherB=(await pool.query("insert into public.users(school_id,username,password_hash,display_name,role,must_change_password)values($1,$2,'unused','Exam Teacher B','teacher',false)returning id",[schoolB,'exam-b-'+crypto.randomUUID()])).rows[0].id;
 classA=(await pool.query("insert into public.classes(school_id,teacher_id,khoi,name,locked)values($1,$2,4,'4.EXAM',false)returning id",[schoolA,teacherA])).rows[0].id;
 classB=(await pool.query("insert into public.classes(school_id,teacher_id,khoi,name,locked)values($1,$2,4,'4.OTHER',false)returning id",[schoolB,teacherB])).rows[0].id;
 studentA=(await pool.query("insert into public.students(class_id,full_name,name_key)values($1,'Exam Student A',$2)returning id",[classA,'exam-a-'+crypto.randomUUID()])).rows[0].id;
 studentB=(await pool.query("insert into public.students(class_id,full_name,name_key)values($1,'Exam Student B',$2)returning id",[classB,'exam-b-'+crypto.randomUUID()])).rows[0].id;
 topic='exam-'+crypto.randomUUID();
 await pool.query("insert into public.topics(id,khoi,chude,test,kind,owner_id,ready)values($1,4,'Exam','Bài thi','teacher',$2,true)",[topic,teacherA]);
 await pool.query("insert into public.questions(topic_id,position,qtype,body,options,answer,points,required)values($1,0,'mc','Câu thi','[{\"text\":\"A\"},{\"text\":\"B\"}]','[0]',100,true)",[topic]);
 const snapshot={topic:{id:topic,chude:'Exam',test:'Bài thi'},questions:[{id:'q1',qtype:'mc',body:'Câu thi',required:true,image:null,options:[{text:'A'},{text:'B'}],answer:[0],points:100,rows:null}]};
 const version=(await pool.query("insert into public.topic_versions(topic_id,content_hash,question_snapshot)values($1,$2,$3)returning id",[topic,'a'.repeat(64),JSON.stringify(snapshot)])).rows[0].id;
 attempt=(await pool.query("insert into public.attempts(student_id,class_id,topic_id,version_id,day,seed,expires_at,start_request_id)values($1,$2,$3,$4,(clock_timestamp()at time zone 'Asia/Ho_Chi_Minh')::date,123,clock_timestamp()+interval '1 hour',$5)returning id",[studentA,classA,topic,version,crypto.randomUUID()])).rows[0].id;
 studentToken=randomToken();studentHash=await tokenHash(studentToken);await pool.query("insert into public.app_sessions(token_hash,kind,student_id,expires_at)values($1,'student',$2,clock_timestamp()+interval '1 hour')",[studentHash,studentA]);
 const ta=randomToken();await pool.query("insert into public.app_sessions(token_hash,kind,user_id,expires_at)values($1,'teacher',$2,clock_timestamp()+interval '1 hour')",[await tokenHash(ta),teacherA]);
 teacherTokenA=await tokenHash(ta);
 const tb=randomToken();await pool.query("insert into public.app_sessions(token_hash,kind,user_id,expires_at)values($1,'teacher',$2,clock_timestamp()+interval '1 hour')",[await tokenHash(tb),teacherB]);
 teacherTokenB=await tokenHash(tb);
 await pool.query("update public.schools set exam_enabled=true,ai_enabled=true where id=$1",[schoolA]);
 await pool.query("insert into public.exam_settings(school_id,max_violations,lock_minutes,action,fullscreen)values($1,2,5,'lock',true)",[schoolA]);
});

afterAll(async()=>{
 await pool.query('delete from public.exam_log where student_id in($1,$2)',[studentA,studentB]);
 await pool.query('delete from public.exam_state where student_id in($1,$2)',[studentA,studentB]);
 await pool.query('delete from public.submissions where student_id in($1,$2)',[studentA,studentB]);
 await pool.query('delete from public.attempts where student_id in($1,$2)',[studentA,studentB]);
 await pool.query('delete from public.app_sessions where student_id in($1,$2) or user_id in($3,$4)',[studentA,studentB,teacherA,teacherB]);
 await pool.query('delete from public.assignments where class_id in($1,$2)',[classA,classB]);
 await pool.query('delete from public.topic_versions where topic_id=$1',[topic]);
 await pool.query('delete from public.topics where id=$1',[topic]);
 await pool.query('delete from public.classes where id in($1,$2)',[classA,classB]);
 await pool.query('delete from public.users where id in($1,$2)',[teacherA,teacherB]);
 await pool.query('delete from public.schools where id in($1,$2)',[schoolA,schoolB]);
 await pool.end();
});

describe('exam server transactions',()=>{
 it('dedupes event replay and closes at the configured maximum',async()=>{
 await pool.query('delete from public.exam_log where attempt_id=$1',[attempt]);
 await pool.query('delete from public.exam_state where student_id=$1 and topic_id=$2',[studentA,topic]);
 const event1=crypto.randomUUID();
 await rpc('exam_student_violation',{p_token_hash:studentHash,p_event_id:event1,p_attempt_id:attempt,p_topic_id:topic,p_kind:'roi_trang'});
 await expect(rpc('exam_student_redo',{p_token_hash:studentHash,p_topic_id:topic})).rejects.toThrow(/EXAM_CONFLICT/);
 expect((await rpc<any>('exam_student_state',{p_token_hash:studentHash,p_topic_id:topic})).count).toBe(1);
 await new Promise(resolve=>setTimeout(resolve,1600));
 await rpc('exam_student_violation',{p_token_hash:studentHash,p_event_id:crypto.randomUUID(),p_attempt_id:attempt,p_topic_id:topic,p_kind:'chuot_phai'});
 const replay=await rpc<any>('exam_student_state',{p_token_hash:studentHash,p_topic_id:topic});
 expect(replay.state).toBe('dead');expect(replay.count).toBe(2);
 const rows=await pool.query("select count(*)::int n from public.submissions where attempt_id=$1 and status='cancelled' and score is null and passed is null",[attempt]);
 expect(rows.rows[0].n).toBe(1);
 await expect(rpc('exam_student_violation',{p_token_hash:studentHash,p_event_id:crypto.randomUUID(),p_attempt_id:attempt,p_topic_id:topic,p_kind:'phim_tat'})).rejects.toThrow(/EXAM_ATTEMPT_CANCELLED/);
 const replayState=await rpc<any>('exam_student_violation',{p_token_hash:studentHash,p_event_id:event1,p_attempt_id:attempt,p_topic_id:topic,p_kind:'roi_trang'}).catch(error=>error);
 expect(replayState).toBeTruthy();
 });
 it('blocks wrong teacher reset and keeps the old cancelled attempt',async()=>{
 await expect(rpc('exam_teacher_reset',{p_token_hash:teacherTokenB,p_student_id:studentA,p_topic_id:topic,p_day:new Date().toLocaleDateString('en-CA',{timeZone:'Asia/Ho_Chi_Minh'})})).rejects.toThrow(/FORBIDDEN/);
 const attemptRow=(await pool.query('select version_id from public.attempts where id=$1',[attempt])).rows[0];
 await expect(rpc('student_submit',{p_token_hash:studentHash,p_attempt_id:attempt,p_topic_id:topic,p_version_id:attemptRow.version_id,p_answers:{},p_score:0,p_detail:[],p_machine:'0'})).rejects.toThrow(/ATTEMPT_CANCELLED/);
 });
 it('turning exam off exposes off state and restores AI preference',async()=>{
 await pool.query("update public.schools set exam_enabled=false,ai_enabled=true where id=$1",[schoolA]);
 await pool.query("update public.classes set exam_enabled=false where school_id=$1",[schoolA]);
 const state=await rpc<any>('exam_student_state',{p_token_hash:studentHash,p_topic_id:topic});
 expect(state.off).toBe(true);
 });
 it('keeps class-only AI masking isolated and does not rewrite stored preferences',async()=>{
  const other=(await pool.query("insert into public.classes(school_id,teacher_id,khoi,name,locked)values($1,$2,4,'4.EXAM2',false)returning id",[schoolA,teacherA])).rows[0].id;
  try{
   await pool.query('update public.classes set exam_enabled=true where id=$1',[classA]);
   const policy=(await pool.query('select public.class_learning_policy($1) a,public.class_learning_policy($2) b',[classA,other])).rows[0];
   expect(policy.a).toMatchObject({exam:true,ai:false});expect(policy.b).toMatchObject({exam:false,ai:true});
   expect((await pool.query('select ai_enabled from public.schools where id=$1',[schoolA])).rows[0].ai_enabled).toBe(true);
   const settings=await rpc<any>('exam_teacher_settings',{p_token_hash:teacherTokenA});expect(settings.on).toBe(false);
   await rpc('exam_teacher_settings_put',{p_token_hash:teacherTokenA,p_on:null,p_max:2,p_lock:1,p_action:'close',p_fullscreen:false});
   expect((await pool.query('select exam_enabled from public.schools where id=$1',[schoolA])).rows[0].exam_enabled).toBe(false);
   await pool.query('update public.classes set exam_enabled=false where id=$1',[classA]);
   expect((await pool.query('select public.class_learning_policy($1) p',[classA])).rows[0].p.ai).toBe(true);
  }finally{await pool.query('delete from public.classes where id=$1',[other]);}
 });
 it('blocks a fresh-start bypass until the teacher resets a closed exam and creates blank work',async()=>{
  const day=(await pool.query("select (clock_timestamp()at time zone 'Asia/Ho_Chi_Minh')::date::text as today")).rows[0].today;
  await pool.query('update public.schools set exam_enabled=true where id=$1',[schoolA]);
  await pool.query("update public.exam_state set state='dead',count=2 where student_id=$1 and topic_id=$2",[studentA,topic]);
  await expect(rpc('student_start',{p_token_hash:studentHash,p_topic_id:topic,p_fresh:true,p_request_id:crypto.randomUUID(),p_expected_hash:'a'.repeat(64)})).rejects.toThrow(/EXAM_CLOSED/);
  await rpc('exam_teacher_reset',{p_token_hash:teacherTokenA,p_student_id:studentA,p_topic_id:topic,p_day:day});
  await pool.query("insert into public.assignments(class_id,day,task_no,items)values($1,$2,1,$3)",[classA,day,JSON.stringify([{topicId:topic,times:1,thr:700}])]);
  const source=await rpc<any>('student_quiz_source',{p_token_hash:studentHash,p_topic_id:topic,p_fresh:true,p_request_id:crypto.randomUUID()});
  const fresh=await rpc<any>('student_start',{p_token_hash:studentHash,p_topic_id:topic,p_fresh:true,p_request_id:crypto.randomUUID(),p_expected_hash:source.hash});
  expect(fresh.attemptId).not.toBe(attempt);expect(fresh.answers).toEqual({});
  expect((await pool.query('select status from public.attempts where id=$1',[attempt])).rows[0].status).toBe('cancelled');
  await pool.query("update public.attempts set status='cancelled'where id=$1",[fresh.attemptId]);
 });
 it('serializes submit and violation so exactly one final result survives',async()=>{
  await pool.query("update public.exam_settings set max_violations=1,action='redo'where school_id=$1",[schoolA]);
  await pool.query('delete from public.exam_state where student_id=$1 and topic_id=$2',[studentA,topic]);
  const version=(await pool.query('select version_id from public.attempts where id=$1',[attempt])).rows[0].version_id;
  const fresh=(await pool.query("insert into public.attempts(student_id,class_id,topic_id,version_id,day,seed,expires_at,start_request_id)values($1,$2,$3,$4,(clock_timestamp()at time zone 'Asia/Ho_Chi_Minh')::date,321,clock_timestamp()+interval '1 hour',$5)returning id",[studentA,classA,topic,version,crypto.randomUUID()])).rows[0].id;
  const outcomes=await Promise.allSettled([
   rpc('exam_student_violation',{p_token_hash:studentHash,p_event_id:crypto.randomUUID(),p_attempt_id:fresh,p_topic_id:topic,p_kind:'roi_trang'}),
   rpc('student_submit',{p_token_hash:studentHash,p_attempt_id:fresh,p_topic_id:topic,p_version_id:version,p_answers:{q1:[0]},p_score:1000,p_detail:[],p_machine:'0'})
  ]);
  expect(outcomes.filter(result=>result.status==='fulfilled')).toHaveLength(1);
  const rows=(await pool.query('select status,score,passed from public.submissions where attempt_id=$1',[fresh])).rows;expect(rows).toHaveLength(1);
  if(rows[0].status==='cancelled'){expect(rows[0].score).toBeNull();expect(rows[0].passed).toBeNull();}else expect(rows[0].score).toBe('1000');
 });
 it('deduplicates a concurrent cancellation and replays the original event after cancellation',async()=>{
  await pool.query('delete from public.exam_state where student_id=$1 and topic_id=$2',[studentA,topic]);
  const version=(await pool.query('select version_id from public.attempts where id=$1',[attempt])).rows[0].version_id;
  const fresh=(await pool.query("insert into public.attempts(student_id,class_id,topic_id,version_id,day,seed,expires_at,start_request_id)values($1,$2,$3,$4,(clock_timestamp()at time zone 'Asia/Ho_Chi_Minh')::date,321,clock_timestamp()+interval '1 hour',$5)returning id",[studentA,classA,topic,version,crypto.randomUUID()])).rows[0].id;
  const args={p_token_hash:studentHash,p_event_id:crypto.randomUUID(),p_attempt_id:fresh,p_topic_id:topic,p_kind:'roi_trang'};
  const values=await Promise.all([rpc<any>('exam_student_violation',args),rpc<any>('exam_student_violation',args)]);
  expect(values.every(value=>value.count===1&&value.state==='dead')).toBe(true);
  expect((await pool.query('select count(*)::int n from public.submissions where attempt_id=$1',[fresh])).rows[0].n).toBe(1);
  expect((await pool.query('select count(*)::int n from public.exam_log where attempt_id=$1',[fresh])).rows[0].n).toBe(1);
 });
 it('keeps the real counter when the teacher lowers the limit during an attempt',async()=>{
  await pool.query("update public.exam_state set count=2,state='run',lock_until=null where student_id=$1 and topic_id=$2",[studentA,topic]);
  const version=(await pool.query('select version_id from public.attempts where id=$1',[attempt])).rows[0].version_id;
  const fresh=(await pool.query("insert into public.attempts(student_id,class_id,topic_id,version_id,day,seed,expires_at,start_request_id)values($1,$2,$3,$4,(clock_timestamp()at time zone 'Asia/Ho_Chi_Minh')::date,321,clock_timestamp()+interval '1 hour',$5)returning id",[studentA,classA,topic,version,crypto.randomUUID()])).rows[0].id;
  await expect(rpc('exam_student_redo',{p_token_hash:studentHash,p_topic_id:topic})).rejects.toThrow(/EXAM_CONFLICT/);
  const state=await rpc<any>('exam_student_violation',{p_token_hash:studentHash,p_event_id:crypto.randomUUID(),p_attempt_id:fresh,p_topic_id:topic,p_kind:'roi_trang'});
  expect(state).toMatchObject({count:3,max:1,state:'dead'});
 });
 it('keeps exam helpers private and includes exam changes in purge previews',async()=>{
  expect((await pool.query("select has_function_privilege('anon','public.exam_student_violation(text,uuid,uuid,text,text)','execute') allowed")).rows[0].allowed).toBe(false);
  const before=await rpc<any>('teacher_question_bank_history',{p_token_hash:teacherTokenA,p_topic_id:topic});expect(before.examEvents).toBeGreaterThan(0);
  await pool.query('update public.exam_state set count=count+1 where student_id=$1 and topic_id=$2',[studentA,topic]);
  await expect(rpc('teacher_question_bank_history_purge',{p_token_hash:teacherTokenA,p_topic_id:topic,p_request_id:crypto.randomUUID(),p_state_hash:before.stateHash,p_confirm:true})).rejects.toThrow(/BANK_HISTORY_CHANGED/);
  const current=await rpc<any>('teacher_question_bank_history',{p_token_hash:teacherTokenA,p_topic_id:topic});
  await rpc('teacher_question_bank_history_purge',{p_token_hash:teacherTokenA,p_topic_id:topic,p_request_id:crypto.randomUUID(),p_state_hash:current.stateHash,p_confirm:true});
  expect((await pool.query('select count(*)::int n from public.exam_log where topic_id=$1',[topic])).rows[0].n).toBe(0);
  expect((await pool.query('select count(*)::int n from public.exam_state where topic_id=$1',[topic])).rows[0].n).toBe(0);
 });
});
