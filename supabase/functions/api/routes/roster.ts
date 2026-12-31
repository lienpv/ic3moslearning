import type {Hono,Context} from 'hono';
import type {ApiConfig,ApiDb} from '../../_shared/db.ts';
import {hashSecret,verifySecret} from '../../_shared/password.ts';
import {requestSessionToken,tokenHash} from '../../_shared/session.ts';
import {ApiError} from './auth.ts';
import {parseBirthDate,parseStudentLine,validClassName,sortStudents} from '../../../../packages/shared/src/students.ts';
type Payload=Record<string,unknown>;
interface PinRef{id:string;classId:string;index:number;counter:number}
interface WriteResult{_pins:PinRef[];id?:string;added?:{id:string;fullName:string;note:string}[];skipped?:string[]}
interface WriteContext{actorId:string;receipt:WriteResult|null;secret:{pinHash:string|null;classId:string}|null}
const uuid=(value:unknown):value is string=>typeof value==='string'&&/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(value);
const clean=(value:string)=>value.normalize('NFC').trim().replace(/\s+/g,' ');
async function read(c:Context):Promise<Payload>{
 let value;try{
  const reader=c.req.raw.body?.getReader(),chunks:Uint8Array[]=[];let size=0;
  if(reader)while(true){const {value:chunk,done}=await reader.read();if(done)break;size+=chunk.length;if(size>128000){await reader.cancel();throw Error();}chunks.push(chunk);}
  const bytes=new Uint8Array(size);let start=0;for(const chunk of chunks){bytes.set(chunk,start);start+=chunk.length;}
  const raw=new TextDecoder().decode(bytes);if(raw.length>40000)throw Error();value=JSON.parse(raw||'{}');
 }catch{throw new ApiError(400,'Thông tin chưa hợp lệ.');}
 if(!value||typeof value!=='object'||Array.isArray(value))throw new ApiError(400,'Thông tin chưa hợp lệ.');return value;
}
function field(input:Payload,key:string,max:number){const value=input[key];if(typeof value!=='string'||value.length>max)throw new ApiError(400,'Thông tin '+key+' chưa hợp lệ.');return clean(value);}
export function registerRoster(app:Hono,{db,config}:{db:ApiDb;config:ApiConfig}){
 async function token(c:Context){const value=requestSessionToken(c.req.raw);if(!value)throw new ApiError(401,'Bạn cần đăng nhập lại.');return tokenHash(value);}
 async function sign(value:string){const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(config.secretPepper),{name:'HMAC',hash:'SHA-256'},false,['sign']);return new Uint8Array(await crypto.subtle.sign('HMAC',key,new TextEncoder().encode(value)));}
 async function pinFor(actor:string,requestId:string,index:number,counter=0){
  for(let attempt=0;;attempt++){const bytes=await sign(`roster-pin:v1:${actor}:${requestId}:${index}:${counter}:${attempt}`),view=new DataView(bytes.buffer);for(let i=0;i<8;i++){const n=view.getUint32(i*4);if(n<4294960000)return String(n%10000).padStart(4,'0');}}
 }
 async function mutate(c:Context,action:string,data:Payload,input:Payload,studentId:string|null=null,classId:string|null=null){
  const hash=await token(c),rawRequestId=input.requestId===undefined?crypto.randomUUID():input.requestId;
  if(!uuid(rawRequestId))throw new ApiError(400,'Mã yêu cầu chưa hợp lệ.');const requestId=rawRequestId.toLowerCase();
  const fingerprint=Array.from(await sign('roster-write:v1:'+JSON.stringify({action,data,...(action==='student.add'?{offset:input.offset??0,text:input.text}:{})})),b=>b.toString(16).padStart(2,'0')).join('');
  const context=await db.rpc<WriteContext>('teacher_roster_context',{p_token_hash:hash,p_request_id:requestId,p_fingerprint:fingerprint,p_student_id:studentId,p_class_id:classId});
  let result=context.receipt;
  if(!result){
   const write={...data};
   if(action==='student.add'){
    write.students=await Promise.all((data.students as {fullName:string;note:string}[]).map(async(s,index)=>({...s,pinIndex:index,pinHash:await hashSecret(await pinFor(context.actorId,requestId,index),config.secretPepper)})));
   }else if(action==='student.reset'){
    const customPin=typeof data.pin==='string'?data.pin:undefined;
    if(customPin){
     delete write.pin;
     write.previousHash=context.secret?.pinHash??null;write.pinCounter=0;
     write.pinHash=await hashSecret(customPin,config.secretPepper);
    }else{
     let counter=0,pin=await pinFor(context.actorId,requestId,0);
     if(context.secret?.pinHash)while(await verifySecret(pin,context.secret.pinHash,config.secretPepper)){pin=await pinFor(context.actorId,requestId,0,++counter);}
     write.previousHash=context.secret?.pinHash??null;write.pinCounter=counter;
     write.pinHash=await hashSecret(pin,config.secretPepper);
    }
   }
   result=await db.rpc<WriteResult>('teacher_roster_write',{p_token_hash:hash,p_request_id:requestId,p_fingerprint:fingerprint,p_action:action,p_input:write});
  }
  const {_pins,...publicResult}=result;
  if(result.added)return {...publicResult,added:await Promise.all(result.added.map(async row=>{const ref=_pins.find(p=>p.id===row.id)!;return {...row,pin:await pinFor(context.actorId,requestId,ref.index,ref.counter)};}))};
  if(_pins.length){if(action==='student.reset'&&typeof data.pin==='string')return {...publicResult,pin:data.pin};const ref=_pins[0];return {...publicResult,pin:await pinFor(context.actorId,requestId,ref.index,ref.counter)};}
  return publicResult;
 }
 const id=(c:Context)=>{const value=c.req.param('id');if(!uuid(value))throw new ApiError(400,'Mã hồ sơ chưa hợp lệ.');return value.toLowerCase();};
 function classFields(input:Payload,create=false){
  const data:Payload={};if(create||'name'in input){data.name=field(input,'name',20);const error=validClassName(data.name as string);if(error)throw new ApiError(400,error);}
  if(create||'khoi'in input){if(![3,4,5].includes(input.khoi as number))throw new ApiError(400,'Khối phải là 3, 4 hoặc 5.');data.khoi=input.khoi;}
  if(data.name&&data.khoi&&Number((data.name as string)[0])!==data.khoi)throw new ApiError(400,'Khối không khớp tên lớp.');
  if('note'in input)data.note=field(input,'note',1000);if('locked'in input){if(typeof input.locked!=='boolean')throw new ApiError(400,'Trạng thái lớp chưa hợp lệ.');data.locked=input.locked;}
  if('loginMode'in input){if(!['attendance','pin','free'].includes(input.loginMode as string))throw new ApiError(400,'Chế độ đăng nhập chưa hợp lệ.');data.loginMode=input.loginMode;}
  if('schoolId'in input){if(input.schoolId===null||input.schoolId===''){}else if(uuid(input.schoolId))data.schoolId=(input.schoolId as string).toLowerCase();else throw new ApiError(400,'Trường/Cơ sở chưa hợp lệ.');}
  if('teacherId'in input){if(input.teacherId===null||input.teacherId===''){}else if(uuid(input.teacherId))data.teacherId=(input.teacherId as string).toLowerCase();else throw new ApiError(400,'Giáo viên phụ trách chưa hợp lệ.');}
  return data;
 }
 app.get('/api/teacher/classes',async c=>{const catalog=await db.rpc<{classes:({grade:number}&Payload)[]}>('teacher_catalog',{p_token_hash:await token(c)});return c.json(catalog.classes.map(({grade,...cls})=>({...cls,khoi:grade})));});
 app.post('/api/teacher/classes',async c=>{const input=await read(c);return c.json(await mutate(c,'class.create',classFields(input,true),input),201);});
 app.put('/api/teacher/classes/:id',async c=>{const input=await read(c),classId=id(c);await mutate(c,'class.update',{...classFields(input),classId},input,null,classId);return c.body(null,204);});
 app.delete('/api/teacher/classes/:id',async c=>{const input=await read(c),classId=id(c);await mutate(c,'class.delete',{classId},input,null,classId);return c.body(null,204);});
 app.put('/api/teacher/login-modes',async c=>{
  const input=await read(c);
  if(!Array.isArray(input.classIds)||input.classIds.length<1||input.classIds.length>500||!input.classIds.every(uuid))throw new ApiError(400,'Hãy chọn ít nhất 1 lớp hợp lệ.');
  if(!['attendance','pin','free'].includes(input.loginMode as string))throw new ApiError(400,'Chế độ đăng nhập chưa hợp lệ.');
  const classIds=[...new Set((input.classIds as string[]).map(v=>v.toLowerCase()))];
  return c.json(await db.rpc('teacher_class_login_mode_set',{p_token_hash:await token(c),p_class_ids:classIds,p_login_mode:input.loginMode}));
 });
 app.get('/api/teacher/classes/:id/students',async c=>{const rows=await db.rpc<{id:string;fullName:string;note:string}[]>('teacher_roster_students',{p_token_hash:await token(c),p_class_id:id(c)});return c.json(sortStudents(rows));});
 app.post('/api/teacher/classes/:id/students',async c=>{
  const input=await read(c),classId=id(c);if(typeof input.text!=='string'||input.text.length>32000)throw new ApiError(400,'Danh sách tối đa 32.000 ký tự.');
  if(input.enrolledOn!==undefined&&(typeof input.enrolledOn!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(input.enrolledOn)||!Number.isFinite(Date.parse(input.enrolledOn+'T00:00:00Z'))||new Date(input.enrolledOn+'T00:00:00Z').toISOString().slice(0,10)!==input.enrolledOn))throw new ApiError(400,'Ngày vào học chưa hợp lệ.');
  const lines=input.text.split(/\r?\n/),parsed=lines.map(parseStudentLine),valid=parsed.filter((s):s is {fullName:string;note:string;birthDate?:string}=>s!==null),offset=input.offset??0;
  if(lines.length>500||!valid.length||valid.some(s=>s.fullName.length>120||s.note.length>1000)||typeof offset!=='number'||!Number.isInteger(offset)||offset<0||offset%5!==0||offset>=valid.length)throw new ApiError(400,'Danh sách hoặc vị trí lô nhập chưa hợp lệ.');
  if(input.offset===undefined&&valid.length>5)throw new ApiError(400,'Mỗi lô tối đa 5 học sinh.');
  return c.json(await mutate(c,'student.add',{classId,students:valid.slice(offset,offset+5),skipped:lines.filter((_,i)=>!parsed[i]),...(input.enrolledOn!==undefined?{enrolledOn:input.enrolledOn}:{})},input,null,classId),201);
 });
 app.put('/api/teacher/students/:id',async c=>{const input=await read(c),studentId=id(c),data:Payload={studentId};
  if('fullName'in input){data.fullName=field(input,'fullName',120);if(!data.fullName)throw new ApiError(400,'Cần nhập họ và tên.');}if('note'in input)data.note=field(input,'note',1000);
  if('birthDate'in input){
   const raw=input.birthDate;
   if(raw===null||raw==='')data.birthDate=null;
   else{const bd=parseBirthDate(raw);if(!bd)throw new ApiError(400,'Ngày sinh chưa hợp lệ.');data.birthDate=bd;}
  }
  await mutate(c,'student.update',data,input,studentId);return c.body(null,204);
 });
 app.delete('/api/teacher/students/:id',async c=>{const input=await read(c),studentId=id(c);await mutate(c,'student.delete',{studentId},input,studentId);return c.body(null,204);});
 app.post('/api/teacher/students/:id/pin/reset',async c=>{
  const input=await read(c),studentId=id(c);
  let customPin:string|undefined;
  if(input.pin!==undefined&&input.pin!==''){
   if(typeof input.pin!=='string'||!/^\d{4}$/.test(input.pin))throw new ApiError(400,'Mã PIN phải gồm đúng 4 chữ số.');
   customPin=input.pin;
  }
  return c.json(await mutate(c,'student.reset',{studentId,...(customPin?{pin:customPin}:{})},input,studentId));
 });
}
