import type {Context,Hono} from 'hono';
import type {ApiDb} from '../../_shared/db.ts';
import {requestSessionToken,tokenHash} from '../../_shared/session.ts';
import {ApiError} from './auth.ts';
import {readTeacherBody} from './teacherInput.ts';
const uuid=(v:unknown):v is string=>typeof v==='string'&&/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(v);
export function registerSettings(app:Hono,db:ApiDb){
 async function session(c:Context){
  const raw=requestSessionToken(c.req.raw);
  if(!raw)throw new ApiError(401,'Bạn cần đăng nhập lại.');
  return tokenHash(raw);
 }
 app.get('/api/teacher/settings',async c=>{
  const rawSchoolId=c.req.query('schoolId');
  let schoolId:string|null=null;
  if(rawSchoolId){if(!uuid(rawSchoolId))throw new ApiError(400,'Trường/Cơ sở chưa hợp lệ.');schoolId=rawSchoolId.toLowerCase();}
  return c.json(await db.rpc('teacher_settings',{p_token_hash:await session(c),p_school_id:schoolId}));
 });
 app.put('/api/teacher/settings',async c=>{
  const token=await session(c),{classId,schoolId,key,enabled}=await readTeacherBody(c);
  let targetSchool:string|null=null;
  if(schoolId!==undefined&&schoolId!==null&&schoolId!==''){
   if(!uuid(schoolId))throw new ApiError(400,'Trường/Cơ sở chưa hợp lệ.');
   targetSchool=schoolId.toLowerCase();
  }
  if((classId!==null&&!uuid(classId))||
   typeof key!=='string'||!['exam','ai'].includes(key)||typeof enabled!=='boolean')throw new ApiError(400,'Cấu hình chưa hợp lệ.');
  return c.json(await db.rpc('teacher_settings_change',{p_token_hash:token,p_class_id:classId,p_key:key,p_enabled:enabled,p_school_id:targetSchool}));
 });
 app.get('/api/student/runtime-config',async c=>c.json(await db.rpc('student_learning_policy',{p_token_hash:await session(c)})));
}
