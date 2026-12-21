import {beforeEach,afterEach,afterAll,it,expect} from 'vitest';
import {localTestPool} from '../api/helpers/testDb';
import {createApi} from '../../functions/api/app';
import type {ApiDb} from '../../functions/_shared/db';
import {randomToken,tokenHash} from '../../functions/_shared/session';
const pool=localTestPool(),origin='http://localhost:5173';
const db:ApiDb={async rpc<T>(name:string,args:Record<string,unknown>):Promise<T>{const keys=Object.keys(args);return(await pool.query(`select public.${name}(${keys.map((key,index)=>key+'=>$'+(index+1)).join(',')}) value`,keys.map(key=>args[key]!==null&&typeof args[key]==='object'?JSON.stringify(args[key]):args[key]))).rows[0].value;}};
const app=createApi({db,config:{appOrigin:origin,secretPepper:process.env.SECRET_PEPPER!,supabaseUrl:'unused',serviceRoleKey:'unused'}});
let school:string,teacher:string,other:string,cls:string,student:string,teacherCookie:string,studentCookie:string,otherCookie:string,day:string,topics:string[],questions:string[];
const call=(method:string,path:string,data:unknown={},cookie=teacherCookie)=>app.request(path,{method,headers:{Origin:origin,Cookie:cookie,'Content-Type':'application/json',...(cookie===studentCookie?{'X-Study-Owner':school+'/'+student}:{})},...(method==='GET'?{}:{body:JSON.stringify(data)})});
const assign=async(items=[{topicId:topics[0],times:2,thr:900}],extra:Record<string,unknown>={})=>{const response=await call('PUT','/api/teacher/assignments',{requestId:crypto.randomUUID(),day,classIds:[cls],no:null,items,...extra});expect(response.status).toBe(204);};
const start=async(index=0)=>{const response=await call('POST',`/api/student/topics/${topics[index]}/start`,{fresh:true,requestId:crypto.randomUUID()},studentCookie);expect(response.status).toBe(200);return response.json();};
const send=async(attempt:any,index=0)=>call('POST','/api/student/attempts',{attemptId:attempt.attemptId,topicId:topics[index],answers:{[questions[index]]:[0]},machine:'12'},studentCookie);
const today=async()=>{const response=await call('GET','/api/student/today',{},studentCookie);expect(response.status).toBe(200);return response.json();};
beforeEach(async()=>{
 school=(await pool.query("insert into public.schools(name)values('Synthetic teacher integration')returning id")).rows[0].id;
 teacher=(await pool.query("insert into public.users(school_id,username,password_hash,display_name,role,must_change_password)values($1,$2,'unused','Synthetic teacher','teacher',false)returning id",[school,crypto.randomUUID()])).rows[0].id;
 other=(await pool.query("insert into public.users(school_id,username,password_hash,display_name,role,must_change_password)values($1,$2,'unused','Other teacher','teacher',false)returning id",[school,crypto.randomUUID()])).rows[0].id;
 cls=(await pool.query("insert into public.classes(school_id,teacher_id,khoi,name,locked)values($1,$2,4,'4.INTEGRATION',false)returning id",[school,teacher])).rows[0].id;
 student=(await pool.query("insert into public.students(class_id,full_name,name_key)values($1,'Học sinh thử','synthetic')returning id",[cls])).rows[0].id;
 for(const [kind,id]of [['teacher',teacher],['student',student],['teacher',other]]){const token=randomToken();await pool.query('insert into public.app_sessions(token_hash,kind,user_id,student_id,expires_at)values($1,$2,$3,$4,now()+interval\'1 hour\')',[await tokenHash(token),kind,kind==='teacher'?id:null,kind==='student'?id:null]);if(id===teacher)teacherCookie='ic3_session='+token;else if(id===student)studentCookie='ic3_session='+token;else otherCookie='ic3_session='+token;}
 day=(await pool.query("select (clock_timestamp() at time zone 'Asia/Ho_Chi_Minh')::date::text as value")).rows[0].value;topics=[];questions=[];
 for(let index=0;index<2;index++){const topic='INTEGRATION-'+crypto.randomUUID();topics.push(topic);await pool.query("insert into public.topics(id,khoi,chude,test,kind,owner_id,ready)values($1,4,'Synthetic',$2,'teacher',$3,true)",[topic,'Bài '+index,teacher]);questions.push((await pool.query("insert into public.questions(topic_id,position,qtype,body,options,answer,points,required)values($1,0,'mc','Chọn thử','[{\"text\":\"Đúng\"},{\"text\":\"Sai\"}]','[0]',10,true)returning id",[topic])).rows[0].id);}
});
afterEach(async()=>{if(school){await pool.query('delete from public.task_reports where class_id=$1',[cls]);await pool.query('delete from public.submissions where class_id=$1',[cls]);await pool.query('delete from public.attempts where class_id=$1',[cls]);await pool.query('delete from public.topic_versions where topic_id=any($1)',[topics]);await pool.query('delete from public.questions where topic_id=any($1)',[topics]);await pool.query('delete from public.topics where id=any($1)',[topics]);await pool.query('delete from public.teacher_import_receipts where teacher_id in($1,$2)',[teacher,other]);await pool.query('delete from public.app_sessions where user_id in($1,$2)or student_id=$3',[teacher,other,student]);await pool.query('delete from public.classes where id=$1',[cls]);await pool.query('delete from public.resource_revisions where school_id=$1',[school]);await pool.query('delete from public.users where school_id=$1',[school]);await pool.query('delete from public.schools where id=$1',[school]);}});afterAll(()=>pool.end());
it('offers only the latest assignment today and does not start an unassigned topic',async()=>{
 expect(await(await call('GET','/api/student/topics',{},studentCookie)).json()).toEqual([]);await assign();await assign([{topicId:topics[1],times:1,thr:900}]);expect((await(await call('GET','/api/student/topics',{},studentCookie)).json()).map((topic:any)=>topic.id)).toEqual([topics[1]]);expect((await call('POST',`/api/student/topics/${topics[0]}/start`,{fresh:true},studentCookie)).status).toBe(404);
});
it('binds the server threshold, counts only today and reports once only after the required passes',async()=>{
 await assign();expect((await today()).tasks[0].items[0].done).toBe(0);expect((await call('POST','/api/student/tasks/1/report',{machine:'12'},studentCookie)).status).toBe(409);
 for(let index=0;index<2;index++){const result=await(await send(await start())).json();expect(result).toMatchObject({score:1000,threshold:900,passed:true});}
 expect((await today()).tasks[0].items[0].done).toBe(2);await pool.query("update public.submissions set day=day-1 where id=(select id from public.submissions where student_id=$1 limit 1)",[student]);expect((await today()).tasks[0].items[0].done).toBe(1);expect((await call('POST','/api/student/tasks/1/report',{machine:'12'},studentCookie)).status).toBe(409);await pool.query('update public.submissions set day=$1 where student_id=$2',[day,student]);expect((await call('POST','/api/student/tasks/1/report',{machine:'12'},studentCookie)).status).toBe(204);expect((await call('POST','/api/student/tasks/1/report',{machine:'12'},studentCookie)).status).toBe(409);
});
it('retries assignment creation once and never reuses a deleted task number',async()=>{
 const requestId=crypto.randomUUID();await assign(undefined,{requestId});await assign(undefined,{requestId});expect((await(await call('GET',`/api/teacher/assignments?day=${day}&classId=${cls}`)).json()).tasks).toHaveLength(1);await call('DELETE',`/api/teacher/assignments/${cls}/${day}/1`);await assign();expect((await(await call('GET',`/api/teacher/assignments?day=${day}&classId=${cls}`)).json()).tasks[0].no).toBe(2);
});
it('deduplicates reports and cancels deleted attempts so replay cannot resurrect deleted results',async()=>{
 await assign(topics.map(topicId=>({topicId,times:1,thr:900})));const first=await start();expect((await send(first)).status).toBe(200);expect((await send(await start(1),1)).status).toBe(200);await pool.query('insert into public.task_reports(class_id,day,task_no,student_id)values($1,$2,1,$3),($1,$2,2,$3)',[cls,day,student]);
 const reports=await(await call('GET',`/api/teacher/reports?day=${day}&classId=${cls}`)).json();expect(reports.classes[0].students).toHaveLength(1);expect(reports.classes[0].students[0].tasks).toEqual([1,2]);expect((await call('DELETE','/api/teacher/results',{day,classId:cls,expectedCount:2},otherCookie)).status).toBe(403);expect((await call('DELETE','/api/teacher/results',{day,classId:cls,expectedCount:1})).status).toBe(409);expect((await call('DELETE','/api/teacher/results',{day,classId:cls,expectedCount:2})).status).toBe(200);expect((await send(first)).status).toBe(409);expect((await(await call('GET',`/api/teacher/reports?day=${day}&classId=${cls}`)).json()).classes).toEqual([]);
});
it('does not expose private readiness through an anonymous security-definer helper',async()=>{expect((await pool.query("select has_function_privilege('anon','public.assignment_topic_ready(text)','execute') allowed")).rows[0].allowed).toBe(false);});
it('accepts valid grid readiness when assigning a topic',async()=>{
 await pool.query("update public.questions set qtype='grid',options='[{\"text\":\"A\"},{\"text\":\"B\"}]',rows='[{\"text\":\"Dòng\",\"correct\":\"A\",\"points\":10}]'where id=$1",[questions[0]]);
 expect((await pool.query('select public.assignment_topic_ready($1)value',[topics[0]])).rows[0].value).toBe(true);await assign();
});
it('rejects copying an assignment after its topic moved to another grade',async()=>{await assign();await pool.query('update public.topics set khoi=5 where id=$1',[topics[0]]);const toDay=new Date(Date.parse(day+'T00:00:00Z')+86400000).toISOString().slice(0,10);const response=await call('POST','/api/teacher/assignments/copy',{requestId:crypto.randomUUID(),toDay,classIds:[cls],confirm:false});expect(response.status).toBe(403);});
it('returns class identity when viewing assignments from multiple classes',async()=>{const second=(await pool.query("insert into public.classes(school_id,teacher_id,khoi,name)values($1,$2,4,'4.SECOND')returning id",[school,teacher])).rows[0].id;try{await assign(undefined,{classIds:[cls,second]});const response=await(await call('GET',`/api/teacher/assignments?day=${day}`)).json();expect(response.tasks).toHaveLength(2);expect(new Set(response.tasks.map((task:any)=>task.classId))).toEqual(new Set([cls,second]));}finally{await pool.query('delete from public.classes where id=$1',[second]);}});
it('replays concurrent copy requests once, including explicit confirmed append',async()=>{await assign();const toDay=new Date(Date.parse(day+'T00:00:00Z')+86400000).toISOString().slice(0,10);for(const confirm of [false,true]){const payload={requestId:crypto.randomUUID(),toDay,classIds:[cls],confirm};const responses=await Promise.all([call('POST','/api/teacher/assignments/copy',payload),call('POST','/api/teacher/assignments/copy',payload)]);expect(responses.map(response=>response.status)).toEqual([200,200]);expect(await responses[0].json()).toEqual(await responses[1].json());}expect((await(await call('GET',`/api/teacher/assignments?day=${toDay}&classId=${cls}`)).json()).tasks).toHaveLength(2);});
it('lets a regular teacher assign shared topics without gaining publication rights',async()=>{
 await pool.query("update public.topics set kind='shared',owner_id=null where id=$1",[topics[0]]);
 const response=await call('PUT','/api/teacher/assignments',{requestId:crypto.randomUUID(),day,classIds:[cls],no:null,items:[{topicId:topics[0],times:1,thr:900}]});expect(response.status).toBe(204);
 expect((await call('PUT','/api/teacher/topics/'+topics[0]+'/availability',{ready:false})).status).toBe(403);
});

it('returns only the authenticated student class label and grade with today',async()=>{
 const secondClass=(await pool.query("insert into public.classes(school_id,teacher_id,khoi,name,locked)values($1,$2,5,'5.OTHER',false)returning id",[school,other])).rows[0].id;
 const secondStudent=(await pool.query("insert into public.students(class_id,full_name,name_key)values($1,'Other synthetic student','other-synthetic')returning id",[secondClass])).rows[0].id;
 const token=randomToken(),hash=await tokenHash(token);
 await pool.query("insert into public.app_sessions(token_hash,kind,student_id,expires_at)values($1,'student',$2,now()+interval '1 hour')",[hash,secondStudent]);
 try{
  const first=await today(),response=await app.request('/api/student/today',{headers:{Origin:origin,Cookie:'ic3_session='+token,'X-Study-Owner':school+'/'+secondStudent}});expect(response.status).toBe(200);
  const second=await response.json();expect(first).toMatchObject({className:'4.INTEGRATION',grade:4});expect(second).toMatchObject({className:'5.OTHER',grade:5});expect(first.className).not.toBe(second.className);expect(JSON.stringify(first)).not.toContain('5.OTHER');
 }finally{await pool.query('delete from public.app_sessions where token_hash=$1',[hash]);await pool.query('delete from public.students where id=$1',[secondStudent]);await pool.query('delete from public.classes where id=$1',[secondClass]);}
});
it('keeps student_today inaccessible to public clients and executable by the service role',async()=>{
 const permissions=(await pool.query("select has_function_privilege('anon','public.student_today(text)','execute') as anon,has_function_privilege('authenticated','public.student_today(text)','execute') as authenticated,has_function_privilege('service_role','public.student_today(text)','execute') as service")).rows[0];
 expect(permissions).toEqual({anon:false,authenticated:false,service:true});
});
