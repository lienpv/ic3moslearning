import type {Context,Hono} from 'hono';
import type {ApiConfig,ApiDb} from '../../_shared/db.ts';
import {requestSessionToken,tokenHash} from '../../_shared/session.ts';
import {ApiError} from './auth.ts';
import {readTeacherBody} from './teacherInput.ts';
import {parsePeriodRange} from '../../../../packages/shared/src/timetable.ts';
import type {TimetableVersion} from '../../../../packages/shared/src/timetable.ts';

const validDay=(value:unknown):value is string=>{
 if(typeof value!=='string'||! /^\d{4}-\d{2}-\d{2}$/.test(value))return false;
 const timestamp=Date.parse(value+'T00:00:00Z');
 return Number.isFinite(timestamp)&&new Date(timestamp).toISOString().slice(0,10)===value;
};
function validTimetableVersion(value:unknown):value is TimetableVersion{
 if(!value||typeof value!=='object'||Array.isArray(value))return false;
 const item=value as Record<string,unknown>,cells=item.cells;
 if(typeof item.name!=='string'||!item.name.trim()||item.name.length>120||!validDay(item.from)||!cells||typeof cells!=='object'||Array.isArray(cells))return false;
 const days=cells as Record<string,unknown>;
 return ['1','2','3','4','5'].every(day=>Array.isArray(days[day])&&days[day].length===8&&days[day].every(cell=>typeof cell==='string'&&cell.length<=120));
}

const uuid=(value:unknown):value is string=>typeof value==='string'&&/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(value);

export function registerTimetable(app:Hono,{db}:{db:ApiDb;config:ApiConfig}){
 async function hash(c:Context){const raw=requestSessionToken(c.req.raw);if(!raw)throw new ApiError(401,'Bạn cần đăng nhập lại.');return tokenHash(raw);}
 app.get('/api/teacher/timetable',async c=>c.json(await db.rpc<{versions:TimetableVersion[]}>('teacher_timetable_get',{p_token_hash:await hash(c)})));
 app.put('/api/teacher/timetable',async c=>{
  const input=await readTeacherBody(c);
  if(!Array.isArray(input.versions)||input.versions.length>50||!input.versions.every(validTimetableVersion))
   throw new ApiError(400,'Thời khóa biểu cần đủ 5 ngày và 8 tiết cho mỗi phiên bản.');
  const versions=input.versions as TimetableVersion[];
  if(new Set(versions.map(value=>value.from)).size!==versions.length)throw new ApiError(400,'Ngày bắt đầu áp dụng bị trùng.');
  await db.rpc('teacher_timetable_save',{p_token_hash:await hash(c),p_versions:versions});
  return c.body(null,204);
 });
 app.get('/api/teacher/period-times',async c=>{
  const rawSchoolId=c.req.query('schoolId');
  let schoolId:string|null=null;
  if(rawSchoolId){if(!uuid(rawSchoolId))throw new ApiError(400,'Trường/Cơ sở chưa hợp lệ.');schoolId=rawSchoolId.toLowerCase();}
  return c.json(await db.rpc<{schoolId?:string;times:string[];bySchool?:Record<string,string[]>}>('teacher_period_times_get',{p_token_hash:await hash(c),p_school_id:schoolId}));
 });
 app.put('/api/teacher/period-times',async c=>{
  const input=await readTeacherBody(c);
  if(!Array.isArray(input.times)||input.times.length!==8||!input.times.every(value=>typeof value==='string'&&(!value||parsePeriodRange(value)!==null)))
   throw new ApiError(400,'Cần nhập đúng 8 khung giờ.');
  let schoolId:string|null=null;
  if(input.schoolId!==undefined&&input.schoolId!==null&&input.schoolId!==''){
   if(!uuid(input.schoolId))throw new ApiError(400,'Trường/Cơ sở chưa hợp lệ.');
   schoolId=input.schoolId.toLowerCase();
  }
  await db.rpc('teacher_period_times_save',{p_token_hash:await hash(c),p_times:input.times,p_school_id:schoolId});
  return c.body(null,204);
 });
}
