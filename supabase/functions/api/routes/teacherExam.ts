import type {Hono,Context} from 'hono';
import type {ApiDb} from '../../_shared/db.ts';
import {requestSessionToken,tokenHash} from '../../_shared/session.ts';
import {ApiError} from './auth.ts';
import {clampSettings} from '../lib/exam.ts';
import type {ExamSettings} from '../../../../packages/shared/src/exam.ts';
const uuid=(value:unknown):value is string=>typeof value==='string'&&/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(value);
const validDay=(value:unknown):value is string=>typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(value);
async function body(c:Context):Promise<Record<string,unknown>>{try{const value=await c.req.json();if(!value||typeof value!=='object'||Array.isArray(value))throw Error();return value as Record<string,unknown>;}catch{throw new ApiError(400,'Thông tin chưa hợp lệ.');}}
export function registerTeacherExam(app:Hono,{db}:{db:ApiDb}){
 async function session(c:Context){const token=requestSessionToken(c.req.raw);if(!token)throw new ApiError(401,'Bạn cần đăng nhập lại.');return tokenHash(token);}
 async function rpc<T>(name:string,args:Record<string,unknown>):Promise<T>{try{return await db.rpc<T>(name,args);}catch(error){const code=error instanceof Error?error.message:'';if(code==='FORBIDDEN'||code==='UNAUTHENTICATED')throw new ApiError(code==='FORBIDDEN'?403:401,code==='FORBIDDEN'?'Bạn không có quyền thao tác.':'Bạn cần đăng nhập lại.');if(code==='CONFLICT')throw new ApiError(409,'Cấu hình thi vừa thay đổi. Hãy tải lại và thử lại.');if(code==='INVALID_INPUT')throw new ApiError(400,'Cấu hình thi chưa hợp lệ.');throw error instanceof Error?error:new ApiError(503,'Chưa xử lý được yêu cầu.');}}
 app.get('/api/teacher/exam',async c=>c.json(await rpc<ExamSettings>('exam_teacher_settings',{p_token_hash:await session(c)})));
 app.put('/api/teacher/exam',async c=>{const hash=await session(c),input=await body(c);if(input.on!==undefined&&typeof input.on!=='boolean'||typeof input.fullscreen!=='boolean')throw new ApiError(400,'Cấu hình thi chưa hợp lệ.');const settings=clampSettings({on:input.on===true,maxViolations:typeof input.maxViolations==='number'?input.maxViolations:3,lockMinutes:typeof input.lockMinutes==='number'?input.lockMinutes:5,action:input.action,fullscreen:input.fullscreen});return c.json(await rpc<ExamSettings>('exam_teacher_settings_put',{p_token_hash:hash,p_on:input.on===undefined?null:settings.on,p_max:settings.maxViolations,p_lock:settings.lockMinutes,p_action:settings.action,p_fullscreen:settings.fullscreen}));});
 app.get('/api/teacher/exam/violations',async c=>{const hash=await session(c),dayValue=c.req.query('day'),classId=c.req.query('classId');if(!validDay(dayValue)||classId&&(!uuid(classId)))throw new ApiError(400,'Bộ lọc vi phạm chưa hợp lệ.');return c.json(await rpc<unknown[]>('exam_teacher_violations',{p_token_hash:hash,p_day:dayValue,p_class_id:classId||null}));});
 app.post('/api/teacher/exam/reset',async c=>{const hash=await session(c),input=await body(c);if(!uuid(input.studentId)||typeof input.topicId!=='string'||!input.topicId||input.topicId.length>200||!validDay(input.day))throw new ApiError(400,'Thông tin mở khóa chưa hợp lệ.');return c.json(await rpc<{ok:true}>('exam_teacher_reset',{p_token_hash:hash,p_student_id:input.studentId.toLowerCase(),p_topic_id:input.topicId,p_day:input.day}));});
}
