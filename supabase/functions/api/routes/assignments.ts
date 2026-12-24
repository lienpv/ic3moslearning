import type {TeacherCatalog} from '../../../../packages/shared/src/teacherCatalog.ts';
import type {Hono,Context} from 'hono';
import type {ApiDb,ApiConfig} from '../../_shared/db.ts';
import {requestSessionToken,tokenHash} from '../../_shared/session.ts';
import {ApiError} from './auth.ts';
import {validDay as day,readTeacherBody as body} from './teacherInput.ts';

const uuid=(value:unknown):value is string=>typeof value==='string'&&/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(value);

export function registerAssignments(app:Hono,{db}:{db:ApiDb;config:ApiConfig}){
 async function action(c:Context,kind:string,input:Record<string,unknown>,requestId:unknown){if(requestId!==undefined&&!uuid(requestId))throw new ApiError(400,'Mã yêu cầu chưa hợp lệ.');const fingerprint=await tokenHash(JSON.stringify({kind,input}));try{return await db.rpc('teacher_assignment_action',{p_token_hash:await hash(c),p_action:kind,p_input:input,p_request_id:requestId??crypto.randomUUID(),p_fingerprint:fingerprint});}catch(error){if(error instanceof Error&&error.message==='QUIZ_NOT_READY')throw new ApiError(400,'Bộ đề chưa đủ câu hỏi, đáp án hoặc ảnh được hỗ trợ để giao bài.');throw error;}}
 async function hash(c:Context){const token=requestSessionToken(c.req.raw);if(!token)throw new ApiError(401,'Bạn cần đăng nhập lại.');return tokenHash(token);}
 app.get('/api/teacher/assignments',async c=>{
  const token=await hash(c),query=c.req.query();
  if(!day(query.day))throw new ApiError(400,'Ngày nhiệm vụ chưa hợp lệ.');
  if(query.classId&&!uuid(query.classId))throw new ApiError(400,'Lớp học chưa hợp lệ.');
  return c.json(await db.rpc('teacher_assignments_get',{p_token_hash:token,p_day:query.day,p_class_id:query.classId?query.classId.toLowerCase():null}));
 });
 app.put('/api/teacher/assignments',async c=>{
  const token=await hash(c),input=await body(c);
  if(!day(input.day)||!Array.isArray(input.classIds)||input.classIds.length<1||input.classIds.length>50||!input.classIds.every(uuid))throw new ApiError(400,'Ngày hoặc danh sách lớp chưa hợp lệ.');
  if(input.no!==null&&(!Number.isInteger(input.no)||Number(input.no)<1))throw new ApiError(400,'Số nhiệm vụ chưa hợp lệ.');
  if(!Array.isArray(input.items)||input.items.length<1||input.items.length>50)throw new ApiError(400,'Nhiệm vụ cần ít nhất một bộ đề.');
  const classIds=(input.classIds as string[]).map(id=>id.toLowerCase());
  const catalog=await db.rpc<TeacherCatalog>('teacher_catalog',{p_token_hash:token});
  const classes=classIds.map(id=>catalog.classes.find(cls=>cls.id===id)).filter((cls):cls is NonNullable<typeof cls>=>Boolean(cls));
  if(classes.length!==classIds.length)throw new ApiError(403,'Bạn không có quyền giao bài cho lớp này.');
  for(const raw of input.items){
   if(!raw||typeof raw!=='object'||(typeof (raw as Record<string,unknown>).topicId!=='string'||((raw as Record<string,unknown>).topicId as string).length>200))throw new ApiError(400,'Mục nhiệm vụ chưa hợp lệ.');
   const item=raw as Record<string,unknown>,topicId=(item.topicId as string).slice(0,200),times=item.times,thr=item.thr;
   if(!Number.isInteger(times)||Number(times)<1||Number(times)>20||!Number.isInteger(thr)||Number(thr)<0||Number(thr)>1000)throw new ApiError(400,'Số lần hoặc điểm đạt của nhiệm vụ chưa hợp lệ.');
   if((input.items as Record<string,unknown>[]).filter(value=>value.topicId===topicId).length!==1)throw new ApiError(400,'Mỗi bộ đề chỉ xuất hiện một lần trong nhiệm vụ.');
   const topic=catalog.topics.find(row=>row.id===topicId);
   if(!topic)throw new ApiError(400,'Bộ đề không thuộc quyền quản lý của bạn.');
   if(topic.kind!=='teacher'||topic.effectiveScope!==undefined&&topic.effectiveScope!=='private'||catalog.actorId&&topic.ownerId!==catalog.actorId)throw new ApiError(403,'Hãy sao chép bộ đề vào kho riêng trước khi giao bài.');
   const mismatch=classes.find(cls=>cls.grade!==topic.grade);
   if(mismatch){const name=catalog.classes.find(cls=>cls.id===mismatch.id)?.name||'Lớp đã chọn';throw new ApiError(400,`Lớp ${name} không cùng khối với bộ đề ${topicId}.`);}
   // Full readiness is checked again inside the assignment transaction for the teacher’s private topics.
  }
  const items=(input.items as Record<string,unknown>[]).map(item=>({topicId:item.topicId,times:item.times,thr:item.thr}));
  await action(c,'put',{day:input.day,classIds:[...new Set(classIds)].sort(),no:input.no===null?null:Number(input.no),items},input.requestId);
  return c.body(null,204);
 });
 app.delete('/api/teacher/assignments/:classId/:day/:no',async c=>{
  const token=await hash(c),classId=c.req.param('classId'),date=c.req.param('day'),no=Number(c.req.param('no'));
  if(!uuid(classId)||!day(date)||!Number.isInteger(no)||no<1)throw new ApiError(400,'Nhiệm vụ chưa hợp lệ.');
  await db.rpc('teacher_assignments_delete',{p_token_hash:token,p_class_id:classId.toLowerCase(),p_day:date,p_no:no});
  return c.body(null,204);
 });
 app.post('/api/teacher/assignments/copy',async c=>{
  const token=await hash(c),input=await body(c);
  if(!day(input.toDay)||!Array.isArray(input.classIds)||input.classIds.length<1||input.classIds.length>50||!input.classIds.every(uuid))throw new ApiError(400,'Ngày hoặc danh sách lớp chưa hợp lệ.');
  if(input.confirm!==undefined&&typeof input.confirm!=='boolean')throw new ApiError(400,'Xác nhận sao chép chưa hợp lệ.');
  const classIds=(input.classIds as string[]).map(id=>id.toLowerCase());
  return c.json(await action(c,'copy',{toDay:input.toDay,classIds:[...new Set(classIds)].sort(),confirm:input.confirm===true},input.requestId));
 });
}
