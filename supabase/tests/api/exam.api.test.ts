import{describe,it,expect,vi}from'vitest';
import{Hono}from'hono';
import{registerStudentExam}from'../../functions/api/routes/studentExam.ts';
import{registerTeacherExam}from'../../functions/api/routes/teacherExam.ts';

const origin='https://school.example';
function appFor(student:Record<string,unknown>={},teacher:Record<string,unknown>={}){
 const app=new Hono(),calls:any[]=[];
 const db={async rpc<T>(name:string,args:Record<string,unknown>):Promise<T>{
  calls.push({name,args});
  if(name==='auth_session')return{kind:'student',id:'a6ea3f53-5fc0-4224-a88a-09d586bf7a20',schoolId:'school',classId:'b6ea3f53-5fc0-4224-a88a-09d586bf7a20'}as T;
  if(name.startsWith('exam_student'))return(student as T);
  if(name.startsWith('exam_teacher'))return(teacher as T);
  throw Error(name);
 }};
 registerStudentExam(app,{db});
 registerTeacherExam(app,{db});
 app.onError((error,c)=>c.json({error:error instanceof Error?error.message:'error'},error instanceof Error&&(error as any).status||500));
 return{app,calls};
}

describe('exam HTTP contracts',()=>{
 it('returns off state and never applies a violation when policy is off',async()=>{
  const {app,calls}=appFor({off:true,now:'2026-12-24T10:00:00.000Z'});
  const state=await app.request(origin+'/api/student/exam/state?topicId=topic-1',{headers:{Cookie:'ic3_session='+'a'.repeat(64)}});
  expect(state.status).toBe(200);expect(await state.json()).toMatchObject({off:true});
  await app.request(origin+'/api/student/exam/violation',{method:'POST',headers:{Origin:origin,Cookie:'ic3_session='+'a'.repeat(64),'Content-Type':'application/json'},body:JSON.stringify({eventId:'c6ea3f53-5fc0-4224-a88a-09d586bf7a20',attemptId:'d6ea3f53-5fc0-4224-a88a-09d586bf7a20',topicId:'topic-1',kind:'roi_trang'})});
  expect(calls.some(call=>call.name==='exam_student_violation')).toBe(true);
 });
 it('rejects invalid violation and reset input by code before RPC',async()=>{
  const {app,calls}=appFor();
  const violation=await app.request(origin+'/api/student/exam/violation',{method:'POST',headers:{Cookie:'ic3_session='+'a'.repeat(64),'Content-Type':'application/json'},body:JSON.stringify({eventId:'bad',attemptId:'bad',topicId:'topic-1',kind:'unknown'})});
  expect(violation.status).toBe(400);
  const reset=await app.request(origin+'/api/teacher/exam/reset',{method:'POST',headers:{Cookie:'ic3_session='+'b'.repeat(64),'Content-Type':'application/json'},body:JSON.stringify({studentId:'bad',topicId:'',day:'bad'})});
  expect(reset.status).toBe(400);expect(calls).toEqual([]);
 });
 it('clamps teacher settings at the HTTP boundary',async()=>{
  const {app,calls}=appFor({},{on:true,maxViolations:1,lockMinutes:120,action:'redo',fullscreen:true,aiEnabledBeforeExam:null,updatedAt:null});
  const response=await app.request(origin+'/api/teacher/exam',{method:'PUT',headers:{Cookie:'ic3_session='+'c'.repeat(64),'Content-Type':'application/json'},body:JSON.stringify({on:true,maxViolations:0,lockMinutes:999,action:'bad',fullscreen:true})});
  expect(response.status).toBe(200);
  expect(calls.find(call=>call.name==='exam_teacher_settings_put')?.args).toMatchObject({p_max:1,p_lock:120,p_action:'redo',p_fullscreen:true});
 });
 it('maps stable cancelled and locked RPC errors to HTTP statuses',async()=>{
  const app=new Hono();
  const db={async rpc<T>(name:string):Promise<T>{if(name==='exam_student_redo')throw Error('EXAM_LOCKED');throw Error('EXAM_ATTEMPT_CANCELLED')}};
  registerStudentExam(app,{db});
  app.onError((error,c)=>c.json({error:error instanceof Error?error.message:'error'},(error as any).status||500));
  const response=await app.request(origin+'/api/student/exam/redo',{method:'POST',headers:{Cookie:'ic3_session='+'d'.repeat(64),'Content-Type':'application/json'},body:'{"topicId":"topic-1"}'});
  expect(response.status).toBe(409);expect(await response.json()).toMatchObject({error:expect.stringContaining('khóa')});
 });
});
