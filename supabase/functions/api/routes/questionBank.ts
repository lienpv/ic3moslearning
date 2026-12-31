import type {Hono,Context} from 'hono';
import type {ApiDb,ApiConfig} from '../../_shared/db.ts';
import {requestSessionToken,tokenHash} from '../../_shared/session.ts';
import {ApiError} from './auth.ts';
import {readTeacherBody} from './teacherInput.ts';
import type {BankEntityKind,QuestionBankCatalog} from '../../../../packages/shared/src/questionBank.ts';
const root='/api/teacher/question-bank';
const uuid=(v:unknown):v is string=>typeof v==='string'&&/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(v);
const kind=(v:unknown):v is BankEntityKind=>['programs','subjects','tests'].includes(v as string);
const id=(v:unknown):v is string=>typeof v==='string'&&v.length>0&&v.length<=200&&!/[\/\u0000-\u001f]/.test(v);
const version=(v:unknown):v is number=>Number.isSafeInteger(v)&&Number(v)>0;
const title=(v:unknown,max=160):v is string=>typeof v==='string'&&v.trim().length>0&&v.length<=max;
const canonical=(v:string)=>v.normalize('NFC').trim().replace(/\s+/g,' ');
function requireKeys(input:Record<string,unknown>,allowed:string[]){if(Object.keys(input).some(key=>!allowed.includes(key)))throw new ApiError(400,'Thông tin gửi lên chưa hợp lệ.');}
function fields(input:Record<string,unknown>,entity:BankEntityKind,create:boolean){
 const allowed=entity==='programs'?['title','grade']:entity==='subjects'?['title','programId']:['title','subjectId','formId','externalId'];
 requireKeys(input,['requestId',...(create?[]:['version']),...allowed]);
 if((create&&!title(input.title,entity==='subjects'?120:160))||(input.title!==undefined&&!title(input.title,entity==='subjects'?120:160)))throw new ApiError(400,'Hãy nhập tên hợp lệ.');
 if((entity==='programs'&&create||input.grade!==undefined)&&(!Number.isInteger(input.grade)||Number(input.grade)<3||Number(input.grade)>5))throw new ApiError(400,'Khối chưa hợp lệ.');
 const parent=entity==='subjects'?'programId':entity==='tests'?'subjectId':null;
 if(parent&&((create&&!uuid(input[parent]))||(input[parent]!==undefined&&!uuid(input[parent]))))throw new ApiError(400,'Hãy chọn đúng mục cha.');
 if(input.formId!==undefined&&input.formId!==null&&(typeof input.formId!=='string'||!/^[A-Za-z0-9_-]{10,200}$/.test(input.formId)))throw new ApiError(400,'Link Google Forms chưa hợp lệ.');
 if(input.externalId!==undefined&&!title(input.externalId,100))throw new ApiError(400,'Mã đề chưa hợp lệ.');
 return Object.fromEntries(allowed.filter(key=>Object.hasOwn(input,key)).map(key=>[key,key==='title'?canonical(input[key] as string):input[key]]));
}
export function registerQuestionBank(app:Hono,{db}:{db:ApiDb;config:ApiConfig}){
 async function hash(c:Context){const token=requestSessionToken(c.req.raw);if(!token)throw new ApiError(401,'Bạn cần đăng nhập lại.');return tokenHash(token);}
 async function mutate(c:Context,requestId:unknown,action:string,payload:Record<string,unknown>){if(!uuid(requestId))throw new ApiError(400,'Mã yêu cầu chưa hợp lệ.');return db.rpc('teacher_question_bank_mutate',{p_token_hash:await hash(c),p_request_id:requestId,p_fingerprint:await tokenHash('question-bank:v1:'+JSON.stringify({action,payload})),p_action:action,p_input:payload});}
 app.get(root,async c=>c.json(await db.rpc('teacher_question_bank_get',{p_token_hash:await hash(c)})));
 app.get(root+'/tests/:id/history',async c=>{const topicId=c.req.param('id');if(!id(topicId))throw new ApiError(400,'Mã bộ đề chưa hợp lệ.');return c.json(await db.rpc('teacher_question_bank_history',{p_token_hash:await hash(c),p_topic_id:topicId}));});
 app.post(root+'/tests/:id/history/purge',async c=>{const topicId=c.req.param('id'),input=await readTeacherBody(c);requireKeys(input,['requestId','stateHash','confirm']);if(!id(topicId)||!uuid(input.requestId)||typeof input.stateHash!=='string'||!/^[a-f0-9]{64}$/.test(input.stateHash)||input.confirm!==true)throw new ApiError(400,'Hãy xem thống kê và xác nhận xóa lịch sử.');return c.json(await db.rpc('teacher_question_bank_history_purge',{p_token_hash:await hash(c),p_topic_id:topicId,p_request_id:input.requestId,p_state_hash:input.stateHash,p_confirm:true}));});
 app.post(root+'/tests/:id/copy',async c=>{
  const input=await readTeacherBody(c),sourceId=c.req.param('id');requireKeys(input,['requestId','sourceVersion','targetSubjectId','title']);
  if(!id(sourceId)||!uuid(input.requestId)||!version(input.sourceVersion)||!uuid(input.targetSubjectId)||(input.title!==undefined&&!title(input.title)))throw new ApiError(400,'Thông tin sao chép chưa hợp lệ.');
  const payload={sourceId,sourceVersion:input.sourceVersion,targetSubjectId:input.targetSubjectId,title:input.title===undefined?null:canonical(input.title as string)};
  return c.json(await db.rpc('teacher_question_bank_copy',{p_token_hash:await hash(c),p_request_id:input.requestId,p_fingerprint:await tokenHash('question-bank-copy:v1:'+JSON.stringify(payload)),p_source_id:sourceId,p_source_version:input.sourceVersion,p_target_subject_id:input.targetSubjectId,p_title:payload.title}),201);
 });
 app.post(root+'/sharing',async c=>{
  const input=await readTeacherBody(c);requireKeys(input,['requestId','kind','items','scope','schoolId']);
  if(!kind(input.kind)||!['private','school','system'].includes(input.scope as string)||!Array.isArray(input.items)||input.items.length<1||input.items.length>200)throw new ApiError(400,'Phạm vi hoặc danh sách chọn chưa hợp lệ.');
  const items=input.items.map((row:unknown)=>{if(!row||typeof row!=='object'||Array.isArray(row))throw new ApiError(400,'Danh sách chọn chưa hợp lệ.');const value=row as Record<string,unknown>;requireKeys(value,['id','version']);if(!id(value.id)||input.kind!=='tests'&&!uuid(value.id)||!version(value.version))throw new ApiError(400,'Mã hoặc phiên bản chưa hợp lệ.');return{id:value.id,version:value.version};}).sort((a,b)=>a.id.localeCompare(b.id));
  if(new Set(items.map(row=>row.id)).size!==items.length)throw new ApiError(400,'Danh sách chọn bị trùng.');
  if(input.scope==='school'?!uuid(input.schoolId):input.schoolId!==undefined&&input.schoolId!==null)throw new ApiError(400,'Hãy chọn trường nhận nội dung.');
  return c.json(await mutate(c,input.requestId,'sharing',{kind:input.kind,items,scope:input.scope,schoolId:input.schoolId??null}));
 });
 async function importInput(c:Context){const input=await readTeacherBody(c);requireKeys(input,['requestId','kind','rows','programId','subjectId']);if(!kind(input.kind)||!Array.isArray(input.rows)||input.rows.length<1||input.rows.length>200)throw new ApiError(400,'File nhập phải có từ 1 đến 200 dòng.');const entity=input.kind;
 const parent=entity==='subjects'?'programId':entity==='tests'?'subjectId':null;if(parent&&!uuid(input[parent]))throw new ApiError(400,'Hãy chọn mục cha trước khi nhập.');
 const rows=input.rows.map((row:unknown)=>{if(!row||typeof row!=='object'||Array.isArray(row))throw new ApiError(400,'Dòng nhập chưa hợp lệ.');return fields({...row,...(parent?{[parent]:input[parent]}:{})},entity,true);});
 const names=rows.map(row=>String(row.title).toLocaleLowerCase('vi')+'|'+String(row.grade??''));if(new Set(names).size!==names.length)throw new ApiError(400,'Tên trong file bị trùng.');
 const bank=await db.rpc<QuestionBankCatalog>('teacher_question_bank_get',{p_token_hash:await hash(c)});
 if(parent){const target=entity==='subjects'?bank.programs.find(row=>row.id===input[parent]):bank.subjects.find(row=>row.id===input[parent]);if(!target)throw new ApiError(403,'Bạn không có quyền nhập vào mục này.');}
 return{input,payload:{kind:entity,rows,...(parent?{[parent]:input[parent]}:{})}};
 }
 app.post(root+'/import/preview',async c=>{const{payload}=await importInput(c);return c.json({rows:payload.rows,count:payload.rows.length});});
 app.post(root+'/import/commit',async c=>{const{input,payload}=await importInput(c);return c.json(await mutate(c,input.requestId,'import',payload));});
 app.post(root+'/source-questions',async c=>{
  const input=await readTeacherBody(c);requireKeys(input,['grade','topicIds']);
  if(!Number.isInteger(input.grade)||Number(input.grade)<3||Number(input.grade)>5||!Array.isArray(input.topicIds)||input.topicIds.length<1||input.topicIds.length>100||!input.topicIds.every(id))throw new ApiError(400,'Thông tin lọc câu hỏi chưa hợp lệ.');
  const uniqueTopicIds=[...new Set(input.topicIds as string[])];
  const questions=await db.rpc('teacher_bank_source_questions',{p_token_hash:await hash(c),p_grade:Number(input.grade),p_topic_ids:uniqueTopicIds});
  return c.json({questions});
 });
 app.post(root+'/:kind',async c=>{const entity=c.req.param('kind');if(!kind(entity))throw new ApiError(404,'Không tìm thấy chức năng này.');const input=await readTeacherBody(c),payload=fields(input,entity,true);return c.json(await mutate(c,input.requestId,entity+':create',payload),201);});
 for(const method of ['put','delete'] as const)app[method](root+'/:kind/:id',async c=>{const entity=c.req.param('kind'),recordId=c.req.param('id');if(!kind(entity)||!id(recordId)||entity!=='tests'&&!uuid(recordId))throw new ApiError(400,'Mục được chọn chưa hợp lệ.');const input=await readTeacherBody(c);if(!version(input.version))throw new ApiError(400,'Phiên bản chưa hợp lệ.');let changes={};if(method==='put'){changes=fields(input,entity,false);if(!Object.keys(changes).length)throw new ApiError(400,'Chưa có thay đổi.');}else requireKeys(input,['requestId','version']);const result=await mutate(c,input.requestId,entity+':'+(method==='delete'?'delete':'update'),{...changes,id:recordId,version:input.version});return method==='delete'?c.body(null,204):c.json(result);});
}
