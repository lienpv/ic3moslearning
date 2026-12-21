import {afterAll,beforeAll,it,expect} from 'vitest';
import {localTestPool} from '../api/helpers/testDb';
import {createApi} from '../../functions/api/app';
import type {ApiDb} from '../../functions/_shared/db';
import {randomToken,tokenHash} from '../../functions/_shared/session';

const pool=localTestPool(),origin='http://localhost:5173';
const db:ApiDb={async rpc<T>(name:string,args:Record<string,unknown>):Promise<T>{
 const keys=Object.keys(args),values=keys.map(key=>args[key]!==null&&typeof args[key]==='object'?JSON.stringify(args[key]):args[key]);
 return(await pool.query(`select public.${name}(${keys.map((key,index)=>key+'=>$'+(index+1)).join(',')}) value`,values)).rows[0].value;
}};
const app=createApi({db,config:{appOrigin:origin,secretPepper:process.env.SECRET_PEPPER!,supabaseUrl:'unused',serviceRoleKey:'unused'}});
let school:string,teacher:string,other:string,classId:string,student:string,cookie:string,otherCookie:string,shared:string,foreignTopic:string,day:string;
const ownTopics:string[]=[];
const call=(method:string,path:string,body:unknown={},auth=cookie)=>app.request(origin+path,{method,headers:{Origin:origin,Cookie:auth,'Content-Type':'application/json'},...(method==='GET'?{}:{body:JSON.stringify(body)})});
async function createTopic(title:string){
 const response=await call('POST','/api/teacher/topics',{requestId:crypto.randomUUID(),khoi:4,chude:'Kiểm thử',test:title});
 expect(response.status).toBe(201);const result=await response.json() as {id:string};ownTopics.push(result.id);return result.id;
}
const multipleChoice={qtype:'mc',body:'Chọn đúng',options:[{text:'A'},{text:'B'}],answer:[0],points:5};

beforeAll(async()=>{
 school=(await pool.query("insert into public.schools(name)values('Synthetic teacher content')returning id")).rows[0].id;
 teacher=(await pool.query("insert into public.users(school_id,username,password_hash,display_name,role,must_change_password)values($1,$2,'unused','Content teacher','teacher',false)returning id",[school,'content-'+crypto.randomUUID()])).rows[0].id;
 other=(await pool.query("insert into public.users(school_id,username,password_hash,display_name,role,must_change_password)values($1,$2,'unused','Other content teacher','teacher',false)returning id",[school,'content-other-'+crypto.randomUUID()])).rows[0].id;
 classId=(await pool.query("insert into public.classes(school_id,teacher_id,khoi,name,locked)values($1,$2,4,'4.CONTENT',false)returning id",[school,teacher])).rows[0].id;
 student=(await pool.query("insert into public.students(class_id,full_name,name_key)values($1,'Content student','content-student')returning id",[classId])).rows[0].id;
 shared='SHARED-'+crypto.randomUUID();foreignTopic='FOREIGN-'+crypto.randomUUID();
 await pool.query("insert into public.topics(id,khoi,chude,test,kind,owner_id,ready)values($1,4,'Kho chung','Nguồn','shared',null,false)",[shared]);
 await pool.query("insert into public.questions(topic_id,position,qtype,body,options,answer,points,required)values($1,0,'mc','Câu nguồn','[{\"text\":\"A\"},{\"text\":\"B\"}]','[0]',5,false)",[shared]);
 await pool.query("insert into public.topics(id,khoi,chude,test,kind,owner_id)values($1,4,'Riêng','Của người khác','teacher',$2)",[foreignTopic,other]);
 for(const [id,value]of [[teacher,'teacher'],[other,'other']] as const){const token=randomToken();await pool.query("insert into public.app_sessions(token_hash,kind,user_id,expires_at)values($1,'teacher',$2,now()+interval '1 hour')",[await tokenHash(token),id]);if(value==='teacher')cookie='ic3_session='+token;else otherCookie='ic3_session='+token;}
 day=(await pool.query("select (now() at time zone 'Asia/Ho_Chi_Minh')::date::text day")).rows[0].day;
});

afterAll(async()=>{
 await pool.query('delete from public.task_reports where class_id=$1',[classId]);
 await pool.query('delete from public.assignments where class_id=$1',[classId]);
 await pool.query('delete from public.topic_versions where topic_id=any($1)',[[...ownTopics,shared,foreignTopic]]);
 await pool.query('delete from public.questions where topic_id=any($1)',[[...ownTopics,shared,foreignTopic]]);
 await pool.query('delete from public.topics where id=any($1)',[[...ownTopics,shared,foreignTopic]]);
 await pool.query('delete from public.teacher_content_receipts where teacher_id in($1,$2)',[teacher,other]);
 await pool.query('delete from public.app_sessions where user_id in($1,$2)',[teacher,other]);
 await pool.query('delete from public.students where id=$1',[student]);
 await pool.query('delete from public.classes where id=$1',[classId]);
 await pool.query('delete from public.users where id in($1,$2)',[teacher,other]);
 await pool.query('delete from public.schools where id=$1',[school]);
 await pool.end();
});

it('replays topic and question creates, preserves required defaults and rejects request-id reuse',async()=>{
 const requestId=crypto.randomUUID(),createBody={requestId,khoi:4,chude:'Kiểm thử',test:'Receipt'};
 const first=await call('POST','/api/teacher/topics',createBody),second=await call('POST','/api/teacher/topics',createBody);
 const firstTopic=await first.json(),secondTopic=await second.json();
 expect(firstTopic).toEqual(secondTopic);const topic=(secondTopic as {id:string}).id;ownTopics.push(topic);
 expect((await call('POST','/api/teacher/topics',{...createBody,test:'Khác'})).status).toBe(409);
 const questionRequest=crypto.randomUUID(),questionBody={...multipleChoice,version:1,requestId:questionRequest};
 const q1=await call('POST',`/api/teacher/topics/${topic}/questions`,questionBody),q2=await call('POST',`/api/teacher/topics/${topic}/questions`,questionBody);
 expect(await q1.json()).toEqual(await q2.json());const created=await q2.json() as {id:string};
 let questions=await(await call('GET',`/api/teacher/topics/${topic}/questions`)).json() as {version:number;questions:{id:string;required:boolean}[]};
 expect(questions.questions[0]).toMatchObject({id:created.id,required:true});
 expect((await call('POST',`/api/teacher/topics/${topic}/questions`,{...multipleChoice,answer:[0,1],version:questions.version,requestId:crypto.randomUUID()})).status).toBe(400);
 expect((await call('POST',`/api/teacher/topics/${topic}/questions`,{...multipleChoice,requestId:questionRequest,version:questions.version})).status).toBe(409);
});

it('protects shared and foreign topics and copies shared questions without changing the source',async()=>{
 const before=await(await call('GET',`/api/teacher/topics/${shared}/questions`)).json() as {questions:{required:boolean;position:number}[]};
 expect(before.questions[0]).toMatchObject({required:false,position:0});
 expect((await call('PUT',`/api/teacher/topics/${shared}`,{version:1,test:'Sửa'})).status).toBe(403);
 expect((await call('GET',`/api/teacher/topics/${foreignTopic}/questions`)).status).toBe(403);
 expect((await call('GET',`/api/teacher/topics/${foreignTopic}/questions`,{},otherCookie)).status).toBe(200);
 const copied=await call('POST',`/api/teacher/topics/${shared}/copy`,{requestId:crypto.randomUUID()});
 expect(copied.status).toBe(201);const copy=(await copied.json() as {id:string}).id;ownTopics.push(copy);
 const after=await(await call('GET',`/api/teacher/topics/${copy}/questions`)).json() as {questions:{required:boolean;position:number;body:string}[]};
 expect(after.questions).toMatchObject([{required:false,position:0,body:'Câu nguồn'}]);
 expect((await(await call('GET',`/api/teacher/topics/${shared}/questions`)).json()).questions).toEqual(before.questions);
});

it('orders the complete question set, detects stale versions and keeps old snapshots immutable',async()=>{
 const topic=await createTopic('Snapshot'),requestId=crypto.randomUUID();
 const first=await call('POST',`/api/teacher/topics/${topic}/questions`,{...multipleChoice,version:1,requestId});
 const q1=(await first.json() as {id:string}).id;
 const second=await call('POST',`/api/teacher/topics/${topic}/questions`,{...multipleChoice,body:'Câu hai',version:2,requestId:crypto.randomUUID()});
 const q2=(await second.json() as {id:string}).id;
 const current=await(await call('GET',`/api/teacher/topics/${topic}/questions`)).json() as {version:number};
 const reorder=await call('PUT',`/api/teacher/topics/${topic}/questions/order`,{version:current.version,ids:[q2,q1]});
 expect(reorder.status).toBe(204);
 expect((await call('PUT',`/api/teacher/topics/${topic}/questions/order`,{version:current.version,ids:[q1,q2]})).status).toBe(409);
 const reordered=await(await call('GET',`/api/teacher/topics/${topic}/questions`)).json() as {version:number;questions:{id:string;position:number}[]};
 expect(reordered.questions.map(value=>[value.id,value.position])).toEqual([[q2,0],[q1,1]]);
 const snapshot={questions:[{id:q1,body:'Ảnh chụp cũ'}]},contentHash='a'.repeat(64);
 const versionId=(await pool.query('insert into public.topic_versions(topic_id,content_hash,question_snapshot)values($1,$2,$3)returning id',[topic,contentHash,JSON.stringify(snapshot)])).rows[0].id;
 await call('PUT','/api/teacher/questions/'+q1,{...multipleChoice,body:'Nội dung mới',version:reordered.version});
 expect((await pool.query('select question_snapshot from public.topic_versions where id=$1',[versionId])).rows[0].question_snapshot).toEqual(snapshot);
 expect((await call('DELETE',`/api/teacher/topics/${topic}`,{version:reordered.version+1})).status).toBe(409);
});

it('counts topic usage and removes only its item from an assignment',async()=>{
 const topic=await createTopic('Usage');
 await pool.query('insert into public.assignments(class_id,day,task_no,items)values($1,$2,1,$3)',[classId,day,JSON.stringify([{topicId:topic},{topicId:shared}])]);
 expect(await(await call('GET',`/api/teacher/topics/${topic}/usage`)).json()).toEqual({assignments:1,submissions:0});
 expect((await call('DELETE',`/api/teacher/topics/${topic}`,{version:1})).status).toBe(204);
 const result=(await pool.query('select items from public.assignments where class_id=$1',[classId])).rows[0].items;
 expect(result).toEqual([{topicId:shared}]);
});
