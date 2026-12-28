import type {Hono,Context} from 'hono';
import type {ApiDb,ApiConfig} from '../../_shared/db.ts';
import {sessionToken,tokenHash} from '../../_shared/session.ts';
import {ApiError} from './auth.ts';

const uuid=(value:unknown):value is string=>typeof value==='string'&&/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(value);
const day=(value:unknown):value is string=>typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(value)&&!Number.isNaN(Date.parse(value+'T00:00:00Z'));
async function body(c:Context):Promise<Record<string,unknown>>{try{const value=await c.req.json();if(!value||typeof value!=='object'||Array.isArray(value))throw Error();return value as Record<string,unknown>;}catch{throw new ApiError(400,'Thông tin chưa hợp lệ.');}}

export function registerResults(app:Hono,{db}:{db:ApiDb;config:ApiConfig}){
 async function hash(c:Context){const token=sessionToken(c.req.header('Cookie'));if(!token)throw new ApiError(401,'Bạn cần đăng nhập lại.');return tokenHash(token);}
 app.get('/api/teacher/results',async c=>{
  const token=await hash(c),query=c.req.query();
  if(!day(query.day))throw new ApiError(400,'Ngày kết quả chưa hợp lệ.');
  if(query.classId&&!uuid(query.classId))throw new ApiError(400,'Lớp học chưa hợp lệ.');
  const task=query.task||'all';
  if(task!=='all'&&task!=='none'&&(!/^[1-9][0-9]*$/.test(task)))throw new ApiError(400,'Bộ lọc nhiệm vụ chưa hợp lệ.');
  return c.json(await db.rpc('teacher_results_source',{p_token_hash:token,p_day:query.day,p_class_id:query.classId?query.classId.toLowerCase():null,p_task:task,p_query:(query.q||'').slice(0,100)}));
 });
 app.get('/api/teacher/reports',async c=>{
  const token=await hash(c),query=c.req.query();
  if(!day(query.day))throw new ApiError(400,'Ngày báo cáo chưa hợp lệ.');
  if(query.classId&&!uuid(query.classId))throw new ApiError(400,'Lớp học chưa hợp lệ.');
  return c.json(await db.rpc('teacher_result_reports',{p_token_hash:token,p_day:query.day,p_class_id:query.classId?query.classId.toLowerCase():null}));
 });
 app.get('/api/teacher/results/count',async c=>{
  const token=await hash(c),query=c.req.query();
  if(!day(query.day)||!uuid(query.classId))throw new ApiError(400,'Ngày hoặc lớp chưa hợp lệ.');
  return c.json(await db.rpc('teacher_result_count',{p_token_hash:token,p_day:query.day,p_class_id:query.classId.toLowerCase()}));
 });
 app.delete('/api/teacher/results',async c=>{
  const token=await hash(c),input=await body(c);
  if(!day(input.day)||!uuid(input.classId))throw new ApiError(400,'Ngày hoặc lớp chưa hợp lệ.');
  return c.json(await db.rpc('teacher_result_delete',{p_token_hash:token,p_day:input.day,p_class_id:(input.classId as string).toLowerCase()}));
 });
 app.get('/api/teacher/dashboard/source',async c=>{
  const token=await hash(c),query=c.req.query();
  if(!day(query.day))throw new ApiError(400,'Ngày dashboard chưa hợp lệ.');
  if(query.classId&&!uuid(query.classId))throw new ApiError(400,'Lớp học chưa hợp lệ.');
  const days=query.days==='14'?14:7;
  return c.json(await db.rpc('teacher_dashboard_source',{p_token_hash:token,p_day:query.day,p_class_id:query.classId?query.classId.toLowerCase():null,p_days:days}));
 });
}
