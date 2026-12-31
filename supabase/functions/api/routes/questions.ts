import {contentMutation} from './contentMutation.ts';
import type {Context,Hono} from 'hono';
import type {ApiConfig,ApiDb} from '../../_shared/db.ts';
import type {QuestionInput} from '../../../../packages/shared/src/teacherContent.ts';
import {requestSessionToken,tokenHash} from '../../_shared/session.ts';
import {ApiError} from './auth.ts';
import {readTeacherBody} from './teacherInput.ts';
import {validateQuestion} from '../lib/questionRules.ts';

const uuid=(value:unknown):value is string=>typeof value==='string'&&/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(value);
const topicId=(value:unknown):value is string=>typeof value==='string'&&value.length>0&&value.length<=200&&!/[\/\u0000-\u001f]/.test(value);
const version=(value:unknown):value is number=>Number.isSafeInteger(value)&&Number(value)>0;
const asQuestion=(input:Record<string,unknown>):QuestionInput=>({
 qtype:input.qtype as QuestionInput['qtype'],body:input.body as string,options:input.options as QuestionInput['options'],
 ...(input.required!==undefined?{required:input.required as boolean}:{}),
 ...(input.image!==undefined?{image:input.image as string|null}:{}),
 ...(input.rows!==undefined?{rows:input.rows as QuestionInput['rows']}:{}),
 ...(input.answer!==undefined?{answer:input.answer as number[]}:{}),
 ...(input.points!==undefined?{points:input.points as number}:{})
});

export function registerQuestions(app:Hono,{db}:{db:ApiDb;config:ApiConfig}){
 async function hash(c:Context){const token=requestSessionToken(c.req.raw);if(!token)throw new ApiError(401,'Bạn cần đăng nhập lại.');return tokenHash(token);}
 function topic(c:Context){const id=c.req.param('id');if(!topicId(id))throw new ApiError(400,'Mã bộ đề chưa hợp lệ.');return id;}
 function question(c:Context){const id=c.req.param('id');if(!uuid(id))throw new ApiError(400,'Mã câu hỏi chưa hợp lệ.');return id.toLowerCase();}
 function validate(input:Record<string,unknown>){const q=asQuestion(input),error=validateQuestion(q);if(error)throw new ApiError(400,error);return q;}

 app.get('/api/teacher/topics/:id/questions',async c=>c.json(await db.rpc('teacher_topic_questions_get',{p_token_hash:await hash(c),p_topic_id:topic(c)})));
 app.post('/api/teacher/topics/:id/questions',async c=>{
  const topicId=topic(c),input=await readTeacherBody(c),q=validate(input);
  if(!uuid(input.requestId)||!version(input.version))throw new ApiError(400,'Mã yêu cầu hoặc phiên bản bộ đề chưa hợp lệ.');
  const fingerprint=await tokenHash('question:create:v1:'+JSON.stringify({topicId,version:input.version,question:q}));
  const result=await db.rpc<{id:string;version:number}>('teacher_question_create',{p_token_hash:await hash(c),p_topic_id:topicId,p_expected_version:input.version,p_request_id:input.requestId,p_fingerprint:fingerprint,p_input:q});
  c.header('ETag',`"${result.version}"`);return c.json(result,201);
 });
 app.put('/api/teacher/questions/:id',async c=>{
  const id=question(c),input=await readTeacherBody(c),q=validate(input);
  if(!version(input.version))throw new ApiError(400,'Phiên bản bộ đề chưa hợp lệ.');
  const token=await hash(c),result=await contentMutation(db,token,input.requestId,'question-update',{id,version:input.version,question:q},()=>db.rpc<{version:number}>('teacher_question_update',{p_token_hash:token,p_question_id:id,p_expected_version:input.version,p_input:q}));
  c.header('ETag',`"${result.version}"`);return c.body(null,204);
 });
 app.delete('/api/teacher/questions/:id',async c=>{
  const id=question(c),input=await readTeacherBody(c);
  if(!version(input.version))throw new ApiError(400,'Phiên bản bộ đề chưa hợp lệ.');
  const token=await hash(c),result=await contentMutation(db,token,input.requestId,'question-delete',{id,version:input.version},()=>db.rpc<{version:number}>('teacher_question_delete',{p_token_hash:token,p_question_id:id,p_expected_version:input.version}));
  c.header('ETag',`"${result.version}"`);return c.body(null,204);
 });
 app.post('/api/teacher/topics/:id/questions/import-bank',async c=>{
  const topicId=topic(c),input=await readTeacherBody(c);
  if(Object.keys(input).some(key=>!['requestId','version','questionIds'].includes(key)))throw new ApiError(400,'Thông tin gửi lên chưa hợp lệ.');
  if(!uuid(input.requestId)||!version(input.version)||!Array.isArray(input.questionIds)||input.questionIds.length<1||input.questionIds.length>300||!input.questionIds.every(uuid))
   throw new ApiError(400,'Danh sách câu hỏi, mã yêu cầu hoặc phiên bản chưa hợp lệ.');
  const questionIds=(input.questionIds as string[]).map(item=>item.toLowerCase());
  if(new Set(questionIds).size!==questionIds.length)throw new ApiError(400,'Danh sách câu hỏi bị trùng.');
  const fingerprint=await tokenHash('question:import-bank:v1:'+JSON.stringify({topicId,version:input.version,questionIds}));
  const result=await db.rpc<{version:number;added:number;ids:string[]}>('teacher_questions_import_from_bank',{p_token_hash:await hash(c),p_topic_id:topicId,p_expected_version:input.version,p_request_id:input.requestId,p_fingerprint:fingerprint,p_question_ids:questionIds});
  c.header('ETag',`"${result.version}"`);return c.json(result,201);
 });
 app.post('/api/teacher/topics/:id/questions/bulk-delete',async c=>{
  const topicId=topic(c),input=await readTeacherBody(c);
  if(Object.keys(input).some(key=>!['requestId','version','ids'].includes(key)))throw new ApiError(400,'Thông tin gửi lên chưa hợp lệ.');
  if(!uuid(input.requestId)||!version(input.version)||!Array.isArray(input.ids)||input.ids.length<1||input.ids.length>500||!input.ids.every(uuid))
   throw new ApiError(400,'Danh sách câu hỏi, mã yêu cầu hoặc phiên bản chưa hợp lệ.');
  const ids=(input.ids as string[]).map(item=>item.toLowerCase());
  if(new Set(ids).size!==ids.length)throw new ApiError(400,'Danh sách câu hỏi bị trùng.');
  const fingerprint=await tokenHash('question:bulk-delete:v1:'+JSON.stringify({topicId,version:input.version,ids}));
  const result=await db.rpc<{version:number;deleted:number}>('teacher_questions_bulk_delete',{p_token_hash:await hash(c),p_topic_id:topicId,p_expected_version:input.version,p_request_id:input.requestId,p_fingerprint:fingerprint,p_question_ids:ids});
  c.header('ETag',`"${result.version}"`);return c.json(result,200);
 });
 app.put('/api/teacher/topics/:id/questions/order',async c=>{
  const topicId=topic(c),input=await readTeacherBody(c);
  if(!version(input.version)||!Array.isArray(input.ids)||!input.ids.every(uuid)||new Set(input.ids).size!==input.ids.length)
   throw new ApiError(400,'Thứ tự câu hỏi hoặc phiên bản chưa hợp lệ.');
  const token=await hash(c),result=await contentMutation(db,token,input.requestId,'question-order',{id:topicId,version:input.version,ids:input.ids},()=>db.rpc<{version:number}>('teacher_questions_order',{p_token_hash:token,p_topic_id:topicId,p_expected_version:input.version,p_ids:input.ids}));
  c.header('ETag',`"${result.version}"`);return c.body(null,204);
 });
}
