import {beforeAll,afterAll,it,expect} from 'vitest';
import {localTestPool} from './helpers/testDb';
import {createApi} from '../../functions/api/app';
import type {ApiDb} from '../../functions/_shared/db';
import {randomToken,tokenHash} from '../../functions/_shared/session';

const pool=localTestPool(),origin='http://localhost:5173';
const db:ApiDb={async rpc<T>(name:string,args:Record<string,unknown>):Promise<T>{const keys=Object.keys(args);return(await pool.query(`select public.${name}(${keys.map((k,i)=>k+'=>$'+(i+1)).join(',')}) as value`,keys.map(k=>args[k]!==null&&typeof args[k]==='object'?JSON.stringify(args[k]):args[k]))).rows[0].value;}};
const app=createApi({db,config:{appOrigin:origin,secretPepper:process.env.SECRET_PEPPER!,supabaseUrl:'http://127.0.0.1:65421',serviceRoleKey:'unused'}});
let school:string,teacher:string,other:string,cookie:string,otherCookie:string,ownHash:string,class4:string,otherClass4:string,class3:string,topic4:string,unready:string;
const call=(method:string,path:string,body:unknown={},auth=cookie)=>app.request(path,{method,headers:{Origin:origin,Cookie:auth,'Content-Type':'application/json'},...(method==='GET'?{}:{body:JSON.stringify(body)})});

beforeAll(async()=>{
 school=(await pool.query("insert into public.schools(name) values('Synthetic assignments') returning id")).rows[0].id;
 teacher=(await pool.query("insert into public.users(school_id,username,password_hash,display_name,role,must_change_password) values($1,$2,'unused','Assignment Teacher','teacher',false) returning id",[school,'assign-'+crypto.randomUUID()])).rows[0].id;
 other=(await pool.query("insert into public.users(school_id,username,password_hash,display_name,role,must_change_password) values($1,$2,'unused','Other Teacher','teacher',false) returning id",[school,'assign-other-'+crypto.randomUUID()])).rows[0].id;
 for(const [uid,kind] of [[teacher,'own'],[other,'other']] as const){
  const token=randomToken(),hash=await tokenHash(token);
  await pool.query("insert into public.app_sessions(token_hash,kind,user_id,expires_at) values($1,'teacher',$2,now()+interval '1 hour')",[hash,uid]);
  if(kind==='own'){cookie='ic3_session='+token;ownHash=hash;}else otherCookie='ic3_session='+token;
 }
 class4=(await pool.query("insert into public.classes(school_id,teacher_id,khoi,name,locked) values($1,$2,4,'4.G1',false) returning id",[school,teacher])).rows[0].id;
 otherClass4=(await pool.query("insert into public.classes(school_id,teacher_id,khoi,name,locked) values($1,$2,4,'4.G2',false) returning id",[school,teacher])).rows[0].id;
 class3=(await pool.query("insert into public.classes(school_id,teacher_id,khoi,name,locked) values($1,$2,3,'3.G1',false) returning id",[school,teacher])).rows[0].id;
 topic4='assignment-topic-'+crypto.randomUUID();unready='assignment-unready-'+crypto.randomUUID();
 await pool.query("insert into public.topics(id,khoi,chude,test,kind,owner_id,ready) values($1,4,'Synthetic','Task','teacher',$2,true)",[topic4,teacher]);
 await pool.query("insert into public.topics(id,khoi,chude,test,kind,owner_id,ready) values($1,4,'Synthetic','Not ready','teacher',$2,false)",[unready,teacher]);
 await pool.query("insert into public.questions(topic_id,position,qtype,body,options,answer,points,required) values($1,0,'mc','Câu một',$2,'[0]',10,true)",[topic4,JSON.stringify([{text:'Đúng'},{text:'Sai'}])]);
});
afterAll(async()=>{
 await pool.query('delete from public.task_reports where class_id in(select id from public.classes where school_id=$1)',[school]);
 await pool.query('delete from public.assignments where class_id in(select id from public.classes where school_id=$1)',[school]);
 await pool.query('delete from public.resource_revisions where school_id=$1',[school]);
 await pool.query('delete from public.questions where topic_id in($1,$2)',[topic4,unready]);
 await pool.query('delete from public.topics where owner_id in($1,$2)',[teacher,other]);
 await pool.query('delete from public.app_sessions where user_id in($1,$2)',[teacher,other]);
 await pool.query('delete from public.classes where school_id=$1',[school]);
 await pool.query('delete from public.users where school_id=$1',[school]);
 await pool.query('delete from public.schools where id=$1',[school]);
 await pool.end();
});
it('creates, updates, copies and deletes assignments with grade and owner checks',async()=>{
 const day='2026-12-18',item={topicId:topic4,times:3,thr:900};
 const first=await call('PUT','/api/teacher/assignments',{day,classIds:[class4,otherClass4],no:null,items:[item]});
 expect(first.status).toBe(204);
 expect((await call('PUT','/api/teacher/assignments',{day,classIds:[class4],no:null,items:[item]})).status).toBe(204);
 const get=await call('GET',`/api/teacher/assignments?day=${day}&classId=${class4}`);
 expect(get.status).toBe(200);
 expect((await get.json()).tasks.map((task:{no:number})=>task.no)).toEqual([1,2]);
 expect((await call('PUT','/api/teacher/assignments',{day,classIds:[class3],no:null,items:[item]})).status).toBe(400);
 expect((await call('PUT','/api/teacher/assignments',{day,classIds:[class4],no:null,items:[{topicId:topic4,times:0,thr:900}]})).status).toBe(400);
 expect((await call('PUT','/api/teacher/assignments',{day,classIds:[class4],no:null,items:[{topicId:unready,times:3,thr:900}]})).status).toBe(400);
 expect((await call('PUT','/api/teacher/assignments',{day,classIds:[class4],no:null,items:[item]},otherCookie)).status).toBe(403);
 const copy=await call('POST','/api/teacher/assignments/copy',{toDay:'2026-12-19',classIds:[class4]});
 expect((await copy.json()).copied).toContain(class4);
 const existing=await call('POST','/api/teacher/assignments/copy',{toDay:'2026-12-19',classIds:[class4]});
 expect((await existing.json()).needConfirm).toContain(class4);
 const confirmed=await call('POST','/api/teacher/assignments/copy',{toDay:'2026-12-19',classIds:[class4],confirm:true});
 expect((await confirmed.json()).copied).toContain(class4);
 expect((await call('DELETE',`/api/teacher/assignments/${class4}/${day}/2`)).status).toBe(204);
 const after=await call('GET',`/api/teacher/assignments?day=${day}&classId=${class4}`);
 expect((await after.json()).tasks.map((task:{no:number})=>task.no)).toEqual([1]);
});
