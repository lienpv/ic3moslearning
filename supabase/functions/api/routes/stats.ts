import type {Hono,Context} from 'hono';
import type {ApiDb,ApiConfig} from '../../_shared/db.ts';
import {requestSessionToken,tokenHash} from '../../_shared/session.ts';
import {ApiError} from './auth.ts';
import {validMonth as month,readTeacherBody} from './teacherInput.ts';

const uuid=(value:unknown):value is string=>typeof value==='string'&&/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(value);

export function registerStats(app:Hono,{db}:{db:ApiDb;config:ApiConfig}){
 async function hash(c:Context){const token=requestSessionToken(c.req.raw);if(!token)throw new ApiError(401,'Bạn cần đăng nhập lại.');return tokenHash(token);}
 app.get('/api/teacher/stats/teaching/source',async c=>{
  const token=await hash(c),value=c.req.query('month');
  if(!month(value))throw new ApiError(400,'Tháng chưa hợp lệ.');
  return c.json(await db.rpc('teacher_stats_teaching',{p_token_hash:token,p_month:value}));
 });
 app.get('/api/teacher/stats/headcount/source',async c=>{
  const token=await hash(c),value=c.req.query('month');
  if(!month(value))throw new ApiError(400,'Tháng chưa hợp lệ.');
  return c.json(await db.rpc('teacher_stats_headcount',{p_token_hash:token,p_month:value}));
 });
 app.put('/api/teacher/stats/headcount-note',async c=>{
  const token=await hash(c),input=await readTeacherBody(c);
  if(!uuid(input.classId)||!month(input.month)||(typeof input.note!=='string'||input.note.length>1000))throw new ApiError(400,'Thông tin ghi chú chưa hợp lệ.');
  await db.rpc('teacher_stats_headcount_note',{p_token_hash:token,p_class_id:(input.classId as string).toLowerCase(),p_month:input.month,p_note:input.note});
  return c.body(null,204);
 });
}
