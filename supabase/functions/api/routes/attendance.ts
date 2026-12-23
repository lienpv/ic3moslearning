import type {Context,Hono} from 'hono';
import type {ApiConfig,ApiDb} from '../../_shared/db.ts';
import {requestSessionToken,tokenHash} from '../../_shared/session.ts';
import {ApiError} from './auth.ts';
import {readTeacherBody} from './teacherInput.ts';
import {SLOTS,validateSession,type SlotCode} from '../../../../packages/shared/src/roster.ts';

const uuid=(value:unknown):value is string=>typeof value==='string'&&/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(value);
const validSlot=(value:unknown):value is SlotCode|''=>value===''||(typeof value==='string'&&(SLOTS as readonly string[]).includes(value));
const validDay=(value:unknown):value is string=>{
 if(typeof value!=='string'||! /^\d{4}-\d{2}-\d{2}$/.test(value))return false;
 const timestamp=Date.parse(value+'T00:00:00Z');
 return Number.isFinite(timestamp)&&new Date(timestamp).toISOString().slice(0,10)===value;
};
type Session={id:string;day:string;n:number;slot:SlotCode|'';periods:1|2;makeUpFor:string|null;absent:string[];unknown:string[];source:'web'|'import';savedAt:number};
type Attendance={locked:boolean;students:{id:string;fullName:string;periods:{from:string|null;off:string|null}[]}[];sessions:Session[]};
type Supplement={studentId:string;from:string};

export function registerAttendance(app:Hono,{db}:{db:ApiDb;config:ApiConfig}){
 async function hash(c:Context){const raw=requestSessionToken(c.req.raw);if(!raw)throw new ApiError(401,'Bạn cần đăng nhập lại.');return tokenHash(raw);}
 function classId(c:Context){const id=c.req.param('classId');if(!uuid(id))throw new ApiError(400,'Mã lớp chưa hợp lệ.');return id.toLowerCase();}
 function sessionId(c:Context){const id=c.req.param('sessionId');if(!uuid(id))throw new ApiError(400,'Mã buổi học chưa hợp lệ.');return id.toLowerCase();}

 app.get('/api/teacher/classes/:classId/attendance',async c=>{
  return c.json(await db.rpc<Attendance>('teacher_attendance_get',{p_token_hash:await hash(c),p_class_id:classId(c)}));
 });

 app.put('/api/teacher/classes/:classId/attendance',async c=>{
  const id=classId(c),input=await readTeacherBody(c);
  if(!validDay(input.day)||!Number.isInteger(input.n)||Number(input.n)<0||
   !validSlot(input.slot)||
   (input.periods!==1&&input.periods!==2)||
   (input.makeUpFor!==null&&input.makeUpFor!==undefined&&!validDay(input.makeUpFor))||
   !Array.isArray(input.absent)||!input.absent.every(uuid)||
   !Array.isArray(input.off)||!input.off.every(uuid)||
   !Array.isArray(input.supplement)||input.supplement.length>500)
   throw new ApiError(400,'Thông tin điểm danh chưa hợp lệ.');
  if(input.day>new Date(Date.now()+7*3600000).toISOString().slice(0,10))throw new ApiError(400,'Không thể điểm danh cho ngày tương lai.');
  const absent=(input.absent as string[]).map(value=>value.toLowerCase()).sort(),off=(input.off as string[]).map(value=>value.toLowerCase()).sort();
  if(new Set(absent).size!==absent.length||new Set(off).size!==off.length)throw new ApiError(400,'Danh sách học sinh bị trùng.');
  const supplements:Supplement[]=[];
  for(const item of input.supplement){
   if(!item||typeof item!=='object'||Array.isArray(item))throw new ApiError(400,'Thông tin bổ sung ngày vào học chưa hợp lệ.');
   const value=item as Record<string,unknown>;
   if(!uuid(value.studentId)||!validDay(value.from))throw new ApiError(400,'Thông tin bổ sung ngày vào học chưa hợp lệ.');
   supplements.push({studentId:value.studentId.toLowerCase(),from:value.from});
  }
  if(new Set(supplements.map(value=>value.studentId)).size!==supplements.length)throw new ApiError(400,'Danh sách học sinh bổ sung bị trùng.');
  supplements.sort((a,b)=>a.studentId.localeCompare(b.studentId));
  const makeUpFor=(input.makeUpFor||null) as string|null;
  const requestId=input.requestId===undefined?crypto.randomUUID():input.requestId;
  if(!uuid(requestId))throw new ApiError(400,'Mã yêu cầu chưa hợp lệ.');
  const payload={classId:id,day:input.day,n:input.n,slot:input.slot,periods:input.periods,makeUpFor,absent,off,supplement:supplements};
  const token=await hash(c),fingerprint=await tokenHash('attendance:write:v1:'+JSON.stringify(payload));
  const replay=await db.rpc<{n:number;sessions:Session[]}|null>('teacher_attendance_write_receipt_get',{
   p_token_hash:token,p_class_id:id,p_request_id:requestId,p_fingerprint:fingerprint
  });
  if(replay)return c.json(replay);
  const current=await db.rpc<Attendance>('teacher_attendance_get',{p_token_hash:token,p_class_id:id});
  const validation=validateSession({
   day:input.day,slot:input.slot as SlotCode|'',periods:input.periods as number,makeUpFor,
   others:current.sessions.filter(value=>value.day===input.day&&(input.n===0||value.n!==input.n)).map(({n,slot,periods})=>({n,slot,periods})),
   self:input.n as number
  });
  if(validation){
   const lateReplay=await db.rpc<{n:number;sessions:Session[]}|null>('teacher_attendance_write_receipt_get',{
    p_token_hash:token,p_class_id:id,p_request_id:requestId,p_fingerprint:fingerprint
   });
   if(lateReplay)return c.json(lateReplay);
   throw new ApiError(400,validation);
  }
  if(makeUpFor&&(off.length||supplements.length))throw new ApiError(400,'Không thể cho nghỉ học trong buổi học bù.');
  const result=await db.rpc<{n:number;sessions:Session[]}>('teacher_attendance_write',{
   p_token_hash:token,p_class_id:id,p_day:input.day,p_n:input.n,p_slot:input.slot,p_periods:input.periods,
   p_make_up_for:makeUpFor,p_absent:absent,p_off:off,p_supplement:supplements,p_request_id:requestId,p_fingerprint:fingerprint
  });
  return c.json(result);
 });

 app.post('/api/teacher/classes/:classId/attendance/return',async c=>{
  const id=classId(c),input=await readTeacherBody(c);
  if(!uuid(input.studentId)||!validDay(input.day))throw new ApiError(400,'Học sinh hoặc ngày học lại chưa hợp lệ.');
  await db.rpc('teacher_attendance_return',{p_token_hash:await hash(c),p_class_id:id,p_student_id:input.studentId.toLowerCase(),p_day:input.day});
  return c.body(null,204);
 });

 app.delete('/api/teacher/classes/:classId/attendance/:sessionId',async c=>{
  await db.rpc('teacher_attendance_delete',{p_token_hash:await hash(c),p_class_id:classId(c),p_session_id:sessionId(c)});
  return c.body(null,204);
 });
}
