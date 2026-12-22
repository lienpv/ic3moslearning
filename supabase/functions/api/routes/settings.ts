import type {Context,Hono} from 'hono';
import type {ApiDb} from '../../_shared/db.ts';
import {requestSessionToken,tokenHash} from '../../_shared/session.ts';
import {ApiError} from './auth.ts';
import {readTeacherBody} from './teacherInput.ts';
export function registerSettings(app:Hono,db:ApiDb){
 async function session(c:Context){
  const raw=requestSessionToken(c.req.raw);
  if(!raw)throw new ApiError(401,'Bạn cần đăng nhập lại.');
  return tokenHash(raw);
 }
 app.get('/api/teacher/settings',async c=>c.json(await db.rpc('teacher_settings',{p_token_hash:await session(c)})));
 app.put('/api/teacher/settings',async c=>{
  const token=await session(c),{classId,key,enabled}=await readTeacherBody(c);
  if((classId!==null&&(typeof classId!=='string'||!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(classId)))||
   typeof key!=='string'||!['pin','exam','ai'].includes(key)||typeof enabled!=='boolean')throw new ApiError(400,'Cấu hình chưa hợp lệ.');
  return c.json(await db.rpc('teacher_settings_change',{p_token_hash:token,p_class_id:classId,p_key:key,p_enabled:enabled}));
 });
 app.get('/api/student/runtime-config',async c=>c.json(await db.rpc('student_learning_policy',{p_token_hash:await session(c)})));
}
