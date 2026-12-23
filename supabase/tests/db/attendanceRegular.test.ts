import {afterAll,beforeAll,it,expect} from 'vitest';
import {localTestPool} from '../api/helpers/testDb';
import {createApi} from '../../functions/api/app';
import type {ApiDb} from '../../functions/_shared/db';
import {randomToken,tokenHash} from '../../functions/_shared/session';

const pool=localTestPool(),origin='http://localhost:5173';
const db:ApiDb={async rpc<T>(name:string,args:Record<string,unknown>):Promise<T>{
 if(!/^[a-z_]+$/.test(name)||Object.keys(args).some(key=>!/^p_[a-z_]+$/.test(key)))throw Error('Unsafe RPC identifier');
 const keys=Object.keys(args),values=keys.map(key=>args[key]!==null&&typeof args[key]==='object'&&!['p_absent','p_off'].includes(key)?JSON.stringify(args[key]):args[key]);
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
 today=(await pool.query("select (now() at time zone 'Asia/Ho_Chi_Minh')::date::text as day")).rows[0].day;
 for(const [id,value]of [[teacher,'teacher'],[other,'other']] as const){
  const raw=randomToken();await pool.query("insert into public.app_sessions(token_hash,kind,user_id,expires_at)values($1,'teacher',$2,now()+interval '1 hour')",[await tokenHash(raw),id]);
  if(value==='teacher')cookie='ic3_session='+raw;else otherCookie='ic3_session='+raw;
 }
});

afterAll(async()=>{
 await pool.query('delete from public.app_sessions where user_id=any($1)',[[teacher,other]]);
 await pool.query('delete from public.attendance_sessions where class_id=$1',[classId]);
 await pool.query('delete from public.classes where id=$1',[classId]);
 await pool.query('delete from public.timetable_versions where owner_id=any($1)',[[teacher,other]]);
 await pool.query('delete from public.school_period_times where school_id=$1',[school]);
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
 const times=['08h00-08h35','08h45-09h20','09h30-10h05','10h15-10h50','13h30-14h05','14h15-14h50','15h00-15h35','15h45-16h20'];
 expect((await call('PUT','/api/teacher/period-times',{times})).status).toBe(204);
 expect(await(await call('GET','/api/teacher/period-times')).json()).toEqual({times});
});

it('allows the lesson API after attendance for a locked class and rejects it after absence',async()=>{const raw=randomToken(),hash=await tokenHash(raw);await pool.query('update public.classes set locked=true where id=$1',[classId]);await pool.query("insert into public.app_sessions(token_hash,kind,student_id,expires_at)values($1,'student',$2,now()+interval '1 hour')",[hash,student]);try{const input={requestId:crypto.randomUUID(),day:today,n:0,slot:'',periods:1,makeUpFor:null,absent:[],off:[],supplement:[]};expect((await call('PUT',`/api/teacher/classes/${classId}/attendance`,input)).status).toBe(200);const headers={Cookie:'ic3_session='+raw,'X-Study-Owner':school+'/'+student};expect((await app.request('/api/student/today',{headers})).status).toBe(200);await call('PUT',`/api/teacher/classes/${classId}/attendance`,{...input,requestId:crypto.randomUUID(),absent:[student]});expect((await app.request('/api/student/today',{headers})).status).toBe(403);}finally{await pool.query('delete from public.app_sessions where token_hash=$1',[hash]);}});

it('uses historical enrollment for makeup, counts periods on actual teaching day and rejects an ineligible pupil',async()=>{
 const dates=(await pool.query("select ($1::date-7)::text historical,($1::date-3)::text departed",[today])).rows[0];
 const old=(await pool.query("insert into public.students(class_id,full_name,name_key)values($1,'Former pupil','old-'||gen_random_uuid()::text)returning id",[classId])).rows[0].id;
 const fresh=(await pool.query("insert into public.students(class_id,full_name,name_key)values($1,'New pupil','new-'||gen_random_uuid()::text)returning id",[classId])).rows[0].id;
 await pool.query("insert into public.enrollment_periods(student_id,from_date,off_date,source)values($1,null,$2,'w'),($3,$4,null,'w')",[old,dates.departed,fresh,today]);
 const path='/api/teacher/classes/'+classId+'/attendance';
 const body={requestId:crypto.randomUUID(),day:today,n:0,slot:'',periods:2,makeUpFor:dates.historical,absent:[old],off:[],supplement:[]};
 const before=(await pool.query('select coalesce(sum(periods),0)::int n from public.attendance_sessions where class_id=$1 and day=$2',[classId,today])).rows[0].n;
 const saved=await call('PUT',path,body);expect(saved.status).toBe(200);
 const result=await saved.json();
 expect((await pool.query('select day::text,make_up_for::text,periods from public.attendance_sessions where class_id=$1 and day=$2 and n=$3',[classId,today,result.n])).rows[0]).toEqual({day:today,make_up_for:dates.historical,periods:2});
 expect((await pool.query('select sum(periods)::int n from public.attendance_sessions where class_id=$1 and day=$2',[classId,today])).rows[0].n).toBe(before+2);
 expect((await call('PUT',path,{...body,requestId:crypto.randomUUID(),absent:[fresh]})).status).toBe(400);
 const updated=await call('PUT',path,{...body,n:result.n,requestId:crypto.randomUUID(),absent:[]});expect(updated.status).toBe(200);
 const roster=await(await app.request(origin+'/api/public/classes/'+classId+'/students')).json();
 expect(roster.students.map((s:{id:string})=>s.id)).toContain(old);
 expect(roster.students.map((s:{id:string})=>s.id)).not.toContain(fresh);
 expect((await call('PUT',path,{...body,requestId:crypto.randomUUID(),makeUpFor:''})).status).toBe(400);
});

it('rejects future attendance through the API before any session is created',async()=>{
 const future=(await pool.query("select ($1::date+2)::text future_day",[today])).rows[0].future_day;
 const response=await call('PUT','/api/teacher/classes/'+classId+'/attendance',{requestId:crypto.randomUUID(),day:future,n:0,slot:'',periods:1,makeUpFor:null,absent:[],off:[],supplement:[],today:future});
 expect(response.status).toBe(400);expect(await response.json()).toMatchObject({error:'Không thể điểm danh cho ngày tương lai.'});
 expect((await pool.query('select count(*)::int n from public.attendance_sessions where class_id=$1 and day=$2',[classId,future])).rows[0].n).toBe(0);
});
it('rejects future writes in the database even if the API validation is skipped',async()=>{
 const future=(await pool.query("select ($1::date+3)::text future_day",[today])).rows[0].future_day;
 const args={p_token_hash:await tokenHash(cookie.slice('ic3_session='.length)),p_class_id:classId,p_day:future,p_n:0,p_slot:'',p_periods:1,p_make_up_for:null,p_absent:[],p_off:[],p_supplement:[],p_request_id:crypto.randomUUID(),p_fingerprint:'e'.repeat(64)};
 await expect(db.rpc('teacher_attendance_write',args)).rejects.toThrow('INVALID_INPUT');
 expect((await pool.query('select count(*)::int n from public.attendance_sessions where class_id=$1 and day=$2',[classId,future])).rows[0].n).toBe(0);
});
