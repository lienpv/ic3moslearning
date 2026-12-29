import type {Hono,Context} from 'hono';
import type {ApiConfig,ApiDb} from '../../_shared/db.ts';
import {hashSecret} from '../../_shared/password.ts';
import {requestSessionToken,tokenHash} from '../../_shared/session.ts';
import {ApiError} from './auth.ts';
import {parseImportWorkbook,planWorkbookImport,normalizeImportName,type ImportContext,type ImportScope} from '../../../../packages/shared/src/excelImport.ts';

const uuid=(value:unknown):value is string=>typeof value==='string'&&/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(value);

export function registerExcelImport(app:Hono,{db,config}:{db:ApiDb;config:ApiConfig}){
 app.get('/api/teacher/catalog',async c=>{
  const token=requestSessionToken(c.req.raw);if(!token)throw new ApiError(401,'Bạn cần đăng nhập lại.');
  return c.json(await db.rpc('teacher_catalog',{p_token_hash:await tokenHash(token)}));
 });
 async function read(c:Context){
  const token=requestSessionToken(c.req.raw);if(!token)throw new ApiError(401,'Bạn cần đăng nhập lại.');
  const hash=await tokenHash(token);
  // Limit the actual streamed body, not only the caller-controlled Content-Length.
  const reader=c.req.raw.body?.getReader();let size=0;const chunks:Uint8Array[]=[];
  if(!reader)throw new ApiError(400,'Chưa có dữ liệu nhập.');
  while(true){const {value,done}=await reader.read();if(done)break;size+=value.length;if(size>2*1024*1024){await reader.cancel();throw new ApiError(400,'Dữ liệu nhập tối đa 2 MB.');}chunks.push(value);}
  const bytes=new Uint8Array(size);let start=0;for(const chunk of chunks){bytes.set(chunk,start);start+=chunk.length;}
  let input;try{input=JSON.parse(new TextDecoder().decode(bytes));}catch{throw new ApiError(400,'Dữ liệu không hợp lệ.');}
  if(!input||typeof input!=='object'||Array.isArray(input))throw new ApiError(400,'Dữ liệu không hợp lệ.');
  let schoolId:string|null=null;
  if(input.schoolId!==undefined&&input.schoolId!==null&&input.schoolId!==''){
   if(!uuid(input.schoolId))throw new ApiError(400,'Trường/Cơ sở chưa hợp lệ.');
   schoolId=input.schoolId.toLowerCase();
  }
  const context=await db.rpc<ImportContext>('teacher_import_context',{p_token_hash:hash,p_school_id:schoolId});
  const scope:ImportScope=input.scope===undefined?'all':input.scope;
  if(!['all','classes','students','topics'].includes(scope))throw new ApiError(400,'Chức năng nhập không hợp lệ.');
  const parsed=parseImportWorkbook(input.sheets,{scope,existingClasses:context.classes}),plan=planWorkbookImport(parsed.data,context);
  return {input,hash,schoolId,scope,parsed,plan,issues:[...parsed.issues,...plan.issues],parseIssues:parsed.issues};
 }
 app.post('/api/teacher/import/preview',async c=>{const {plan,issues}=await read(c);return c.json({issues,counts:plan.counts,students:plan.data.students.map(({className,externalId,fullName})=>({className,externalId,fullName}))});});
 app.post('/api/teacher/import/commit',async c=>{
  const {input,hash,schoolId,parsed,plan,issues,parseIssues}=await read(c);
  if(parseIssues.length)throw new ApiError(400,'File có lỗi. Kiểm tra bản xem trước.');
  const {offset,pins,requestId}=input;
  if(!Number.isInteger(offset)||offset<0||offset%5!==0||offset>Math.max(0,plan.data.students.length-1)||!Array.isArray(pins)||!pins.every((pin:unknown)=>typeof pin==='string'&&/^\d{4}$/.test(pin))||typeof requestId!=='string'||!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(requestId))throw new ApiError(400,'Lô nhập không hợp lệ.');
  const batch=plan.data.students.slice(offset,offset+5);if(pins.length!==batch.length)throw new ApiError(400,'Lô PIN không hợp lệ.');
  if(issues.length)throw new ApiError(409,'Dữ liệu đã có xung đột. Hãy kiểm tra lại bản xem trước.');
  // Keyed fingerprint binds a receipt to its original private input without storing clear PINs.
  const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(config.secretPepper),{name:'HMAC',hash:'SHA-256'},false,['sign']);
  const signature=await crypto.subtle.sign('HMAC',key,new TextEncoder().encode(JSON.stringify({data:parsed.data,offset,pins,schoolId})));
  const fingerprint=Array.from(new Uint8Array(signature),b=>b.toString(16).padStart(2,'0')).join('');
  const students=await Promise.all(batch.map(async(student,index)=>({...student,nameKey:normalizeImportName(student.fullName),pinHash:await hashSecret(pins[index],config.secretPepper)})));
  const result=await db.rpc('teacher_import_workbook',{p_token_hash:hash,p_request_id:requestId,p_fingerprint:fingerprint,p_classes:plan.data.classes,p_topics:plan.data.topics,p_students:students,p_school_id:schoolId});
  return c.json(result);
 });
}
