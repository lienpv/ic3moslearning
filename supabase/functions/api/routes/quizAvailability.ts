import type {Hono} from 'hono';
import type {ApiDb,ApiConfig} from '../../_shared/db.ts';
import {requestSessionToken,tokenHash} from '../../_shared/session.ts';
import {ApiError} from './auth.ts';
import {assertStartableQuestions,type ReadyQuestion} from '../grading/readiness.ts';
export function registerQuizAvailability(app:Hono,{db}:{db:ApiDb;config:ApiConfig}){
 app.put('/api/teacher/topics/:id/availability',async c=>{
  const token=requestSessionToken(c.req.raw);if(!token)throw new ApiError(401,'Bạn cần đăng nhập lại.');const hash=await tokenHash(token),id=c.req.param('id');
  if(!id||id.length>200)throw new ApiError(400,'Mã bộ đề chưa hợp lệ.');
  let ready:unknown;try{const reader=c.req.raw.body?.getReader(),chunks:Uint8Array[]=[];let size=0;if(reader)for(;;){const {value,done}=await reader.read();if(done)break;size+=value.length;if(size>200){await reader.cancel();throw Error();}chunks.push(value);}const bytes=new Uint8Array(size);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.length;}ready=JSON.parse(new TextDecoder().decode(bytes)).ready;}catch{throw new ApiError(400,'Trạng thái chưa hợp lệ.');}if(typeof ready!=='boolean')throw new ApiError(400,'Trạng thái chưa hợp lệ.');
  const context=await db.rpc<{snapshot:{questions:ReadyQuestion[]};hash:string}>('teacher_quiz_context',{p_token_hash:hash,p_topic_id:id});
  if(ready)try{assertStartableQuestions(context.snapshot.questions);}catch{throw new ApiError(409,'Bộ đề chưa đủ câu hỏi, đáp án hoặc ảnh được hỗ trợ để mở luyện tập.');}
  return c.json(await db.rpc('teacher_quiz_ready',{p_token_hash:hash,p_topic_id:id,p_expected_hash:context.hash,p_ready:ready}));
 });
}
