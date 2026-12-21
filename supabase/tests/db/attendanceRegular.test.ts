import {afterAll,beforeAll,it,expect} from 'vitest';
import {localTestPool} from '../api/helpers/testDb';
import {createApi} from '../../functions/api/app';
import type {ApiDb} from '../../functions/_shared/db';
import {randomToken,tokenHash} from '../../functions/_shared/session';

const pool=localTestPool(),origin='http://localhost:5173';
const db:ApiDb={async rpc<T>(name:string,args:Record<string,unknown>):Promise<T>{
 if(!/^[a-z_]+$/.test(name)||Object.keys(args).some(key=>!/^p_[a-z_]+$/.test(key)))throw Error('Unsafe RPC identifier');
 const keys=Object.keys(args),values=keys.map(key=>args[key]!==null&&typeof args[key]==='object'?JSON.stringify(args[key]):args[key]);
 return(await pool.query(`select public.${name}(${keys.map((key,index)=>key+'=>$'+(index+1)).join(',')}) value`,values)).rows[0].value;
}};
const app=createApi({db,config:{appOrigin:origin,secretPepper:process.env.SECRET_PEPPER!,supabaseUrl:'unused',serviceRoleKey:'unused'}});
let school:string,teacher:string,other:string,classId:string,student:string,cookie:string,otherCookie:string,today:string;
const call=(method:string,path:string,body:unknown={},auth=cookie)=>app.request(origin+path,{method,headers:{Origin:origin,Cookie:auth,'Content-Type':'application/json'},...(method==='GET'?{}:{body:JSON.stringify(body)})});

beforeAll(async()=>{
 school=(await pool.query("insert into public.schools(name)values('Synthetic regular attendance')returning id")).rows[0].id;
 teacher=(await pool.query("insert into public.users(school_id,username,password_hash,display_name,role,must_change_password)values($1,$2,'unused','Attendance teacher','teacher',false)returning id",[school,'attendance-'+crypto.randomUUID()])).rows[0].id;
 other=(await pool.query("insert into public.users(school_id,username,password_hash,display_name,role,must_change_password)values($1,$2,'unused','Other teacher','teacher',false)returning id",[school,'attendance-other-'+crypto.randomUUID()])).rows[0].id;
 classId=(await pool.query("insert into public.classes(school_id,teacher_id,khoi,name,locked)values($1,$2,4,'4.ATTENDANCE',false)returning id",[school,teacher])).rows[0].id;
 student=(await pool.query("insert into public.students(class_id,full_name,name_key)values($1,'Attendance student','attendance-student')returning id",[classId])).rows[0].id;
 today=(await pool.query("select (now() at time zone 'Asia/Ho_Chi_Minh')::date::text day")).rows[0].day;
 for(const [id,value]of [[teacher,'teacher'],[other,'other']] as const){
  const raw=randomToken();await pool.query("insert into public.app_sessions(token_hash,kind,user_id,expires_at)values($1,'teacher',$2,now()+interval '1 hour')",[await tokenHash(raw),id]);
  if(value==='teacher')cookie='ic3_session='+raw;else otherCookie='ic3_session='+raw;
 }
});

afterAll(async()=>{
 await pool.query('delete from public.app_sessions where user_id=any($1)',[[teacher,other]]);
 await pool.query('delete from public.classes where id=$1',[classId]);
 await pool.query('delete from public.users where id=any($1)',[[teacher,other]]);
 await pool.query('delete from public.schools where id=$1',[school]);
 await pool.end();
});

it('replays attendance writes exactly once and rejects request ID reuse with a different payload',async()=>{
 const requestId=crypto.randomUUID(),body={requestId,day:today,n:0,slot:'',periods:1,makeUpFor:null,absent:[],off:[],supplement:[]};
 const first=await call('PUT',`/api/teacher/classes/${classId}/attendance`,body),saved=await first.json();
 expect(first.status).toBe(200);
 const replay=await call('PUT',`/api/teacher/classes/${classId}/attendance`,body);
 expect(replay.status).toBe(200);expect(await replay.json()).toEqual(saved);
 expect((await pool.query('select count(*)::int n from public.attendance_sessions where class_id=$1',[classId])).rows[0].n).toBe(1);
 expect((await call('PUT',`/api/teacher/classes/${classId}/attendance`,{...body,absent:[student]})).status).toBe(409);
});

it('enforces slot overlap and returns only the owning teacher attendance data',async()=>{
 expect((await call('GET',`/api/teacher/classes/${classId}/attendance`,{},otherCookie)).status).toBe(403);
 const path=`/api/teacher/classes/${classId}/attendance`;
 expect((await call('PUT',path,{requestId:crypto.randomUUID(),day:today,n:0,slot:'S1',periods:1,makeUpFor:null,absent:[],off:[],supplement:[]})).status).toBe(200);
 expect((await call('PUT',path,{requestId:crypto.randomUUID(),day:today,n:0,slot:'S1',periods:1,makeUpFor:null,absent:[],off:[],supplement:[]})).status).toBe(400);
});

it('applies off and return periods consistently to a locked-class roster',async()=>{
 await pool.query('update public.classes set locked=true where id=$1',[classId]);
 const path=`/api/teacher/classes/${classId}/attendance`;
 const off=await call('PUT',path,{requestId:crypto.randomUUID(),day:today,n:0,slot:'',periods:1,makeUpFor:null,absent:[],off:[student],supplement:[]});
 expect(off.status).toBe(200);
 const absentRoster=await(await app.request(origin+`/api/public/classes/${classId}/students`)).json() as {status:string;students:{id:string}[]};
 expect(absentRoster.status).toBe('open');expect(absentRoster.students.some(row=>row.id===student)).toBe(false);
 expect((await call('POST',`/api/teacher/classes/${classId}/attendance/return`,{studentId:student,day:today})).status).toBe(204);
 const returned=await(await app.request(origin+`/api/public/classes/${classId}/students`)).json() as {students:{id:string}[]};
 expect(returned.students.some(row=>row.id===student)).toBe(true);
});

it('saves teacher timetable versions and school period times only after validation',async()=>{
 const cells=Object.fromEntries(['1','2','3','4','5'].map(day=>[day,Array(8).fill('')])),versions=[{name:'Áp dụng',from:today,cells}];
 expect((await call('PUT','/api/teacher/timetable',{versions})).status).toBe(204);
 expect(await(await call('GET','/api/teacher/timetable')).json()).toEqual({versions});
 expect((await call('PUT','/api/teacher/timetable',{versions:[...versions,...versions]})).status).toBe(400);
 const times=['08:00','08:45','09:30','10:15','13:30','14:15','15:00','15:45'];
 expect((await call('PUT','/api/teacher/period-times',{times})).status).toBe(204);
 expect(await(await call('GET','/api/teacher/period-times')).json()).toEqual({times});
});
