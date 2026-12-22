import {contentMutation} from './contentMutation.ts';
import type {Context,Hono} from 'hono';
import type {ApiConfig,ApiDb} from '../../_shared/db.ts';
import {requestSessionToken,tokenHash} from '../../_shared/session.ts';
import {ApiError} from './auth.ts';
import {readTeacherBody} from './teacherInput.ts';

const uuid=(value:unknown):value is string=>typeof value==='string'&&/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(value);
const topicId=(value:unknown):value is string=>typeof value==='string'&&value.length>0&&value.length<=200&&!/[\/\u0000-\u001f]/.test(value);
const version=(value:unknown):value is number=>Number.isSafeInteger(value)&&Number(value)>0;
const text=(value:unknown,max:number):value is string=>typeof value==='string'&&value.trim().length>0&&value.length<=max;

export function registerTopics(app:Hono,{db}:{db:ApiDb;config:ApiConfig}){
 async function hash(c:Context){const token=requestSessionToken(c.req.raw);if(!token)throw new ApiError(401,'Bạn cần đăng nhập lại.');return tokenHash(token);}
 function validId(c:Context){const id=c.req.param('id');if(!topicId(id))throw new ApiError(400,'Mã bộ đề chưa hợp lệ.');return id;}

 app.get('/api/teacher/topics',async c=>{
  const raw=c.req.query('khoi'),grade=Number(raw);
  if(!raw||!Number.isInteger(grade)||grade<3||grade>5)throw new ApiError(400,'Khối chưa hợp lệ.');
  return c.json(await db.rpc('teacher_topics_get',{p_token_hash:await hash(c),p_khoi:grade}));
 });
 app.post('/api/teacher/topics',async c=>{
  const input=await readTeacherBody(c);
  if(!uuid(input.requestId)||!Number.isInteger(input.khoi)||Number(input.khoi)<3||Number(input.khoi)>5||
   !text(input.chude,120)||!text(input.test,160))throw new ApiError(400,'Thông tin bộ đề chưa hợp lệ.');
  const payload={khoi:Number(input.khoi),chude:input.chude.trim(),test:input.test.trim()};
  const result=await db.rpc('teacher_topic_create',{
   p_token_hash:await hash(c),p_request_id:input.requestId,p_fingerprint:await tokenHash('topic:create:v1:'+JSON.stringify(payload)),
   p_khoi:payload.khoi,p_chude:payload.chude,p_test:payload.test
  });
  return c.json(result,201);
 });
 app.put('/api/teacher/topics/:id',async c=>{
  const id=validId(c),input=await readTeacherBody(c);
  if(!version(input.version)||(!Object.hasOwn(input,'chude')&&!Object.hasOwn(input,'test'))||
   (Object.hasOwn(input,'chude')&&!text(input.chude,120))||(Object.hasOwn(input,'test')&&!text(input.test,160)))
   throw new ApiError(400,'Tên chủ đề, tên bộ đề hoặc phiên bản chưa hợp lệ.');
  const changes={...(input.chude!==undefined?{chude:(input.chude as string).trim()}:{}),...(input.test!==undefined?{test:(input.test as string).trim()}:{})};
  const token=await hash(c),result=await contentMutation(db,token,input.requestId,'topic-update',{id,version:input.version,changes},()=>db.rpc<{version:number}>('teacher_topic_update',{p_token_hash:token,p_topic_id:id,p_expected_version:input.version,p_changes:changes}));
  c.header('ETag',`"${result.version}"`);return c.body(null,204);
 });
 app.post('/api/teacher/topics/rename-chude',async c=>{
  const input=await readTeacherBody(c);
  if(!Number.isInteger(input.khoi)||Number(input.khoi)<3||Number(input.khoi)>5||!text(input.from,120)||!text(input.to,120))
   throw new ApiError(400,'Tên chủ đề hoặc khối chưa hợp lệ.');
  if(!uuid(input.requestId)||!input.expectedVersions||typeof input.expectedVersions!=='object'||Array.isArray(input.expectedVersions)||Object.entries(input.expectedVersions).some(([id,value])=>!topicId(id)||!version(value)))throw new ApiError(400,'Phiên bản chủ đề chưa hợp lệ.');
  const token=await hash(c);await contentMutation(db,token,input.requestId,'subject-rename',{khoi:input.khoi,from:(input.from as string).trim(),to:(input.to as string).trim(),expectedVersions:input.expectedVersions},async()=>{throw new ApiError(400,'Mã yêu cầu chưa hợp lệ.');});
  return c.body(null,204);
 });
 app.delete('/api/teacher/topics/:id',async c=>{
  const id=validId(c),input=await readTeacherBody(c);
  if(!version(input.version))throw new ApiError(400,'Phiên bản bộ đề chưa hợp lệ.');
  const token=await hash(c);await contentMutation(db,token,input.requestId,'topic-delete',{id,version:input.version},()=>db.rpc('teacher_topic_delete',{p_token_hash:token,p_topic_id:id,p_expected_version:input.version}));
  return c.body(null,204);
 });
 app.get('/api/teacher/topics/:id/usage',async c=>c.json(await db.rpc('teacher_topic_usage',{p_token_hash:await hash(c),p_topic_id:validId(c)})));
 app.post('/api/teacher/topics/:id/copy',async c=>{
  const id=validId(c),input=await readTeacherBody(c);
  if(!uuid(input.requestId)||(input.chude!==undefined&&!text(input.chude,120))||(input.test!==undefined&&!text(input.test,160)))
   throw new ApiError(400,'Thông tin sao chép bộ đề chưa hợp lệ.');
  const payload={sourceId:id,chude:typeof input.chude==='string'?input.chude.trim():null,test:typeof input.test==='string'?input.test.trim():null};
  const result=await db.rpc('teacher_topic_copy',{p_token_hash:await hash(c),p_request_id:input.requestId,p_fingerprint:await tokenHash('topic:copy:v1:'+JSON.stringify(payload)),p_topic_id:id,p_chude:payload.chude,p_test:payload.test});
  return c.json(result,201);
 });
}
