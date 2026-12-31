import type { Hono, Context } from 'hono';
import type { ApiConfig,ApiDb } from '../../_shared/db.ts';
import { hashSecret,verifySecret } from '../../_shared/password.ts';
import { tokenHash,requestSessionToken,randomToken,sessionCookie,requestSessionKind,sessionToken } from '../../_shared/session.ts';
export interface Actor {kind:'teacher'|'student';id:string;schoolId:string;displayName:string;mustChangePassword?:boolean;classId?:string;role?:'admin'|'manager'|'teacher';permissions?:Record<string,boolean>}
export class ApiError extends Error{constructor(public status:400|401|403|404|409|410|413|429|503,public message:string,public code?:string){super(message);}}
async function body(c:Context):Promise<Record<string,unknown>>{try{const value=await c.req.json();if(!value||typeof value!=='object'||Array.isArray(value))throw Error();return value as Record<string,unknown>;}catch{throw new ApiError(400,'Thông tin chưa hợp lệ.');}}
const text=(v:unknown,max=200)=>typeof v==='string'?v.slice(0,max):'';
const dummyHash='ic3-pbkdf2$1$600000$'+'00'.repeat(16)+'$'+'00'.repeat(32);
const uuid=(value:unknown):value is string=>typeof value==='string'&&/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(value);
function generatePin(){let n:number;do{n=crypto.getRandomValues(new Uint32Array(1))[0];}while(n>=4294960000);return String(n%10000).padStart(4,'0');}
async function weakEtag(payload:string):Promise<string>{
 const digest=new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(payload)));
 let hex='';for(let i=0;i<12;i++)hex+=digest[i].toString(16).padStart(2,'0');
 return `W/"${hex}"`;
}
async function jsonWithEtag(c:Context,data:unknown){
 const json=JSON.stringify(data),etag=await weakEtag(json);
 c.header('ETag',etag);
 if(c.req.header('If-None-Match')===etag)return c.body(null,304);
 return c.body(json,200,{'Content-Type':'application/json; charset=UTF-8'});
}
export function registerAuth(app:Hono,{db,config}:{db:ApiDb;config:ApiConfig}){
 async function actor(c:Context){const token=requestSessionToken(c.req.raw);const found=token?await db.rpc<Actor|null>('auth_session',{p_token_hash:await tokenHash(token)}):null;if(!found||(c.req.path==='/api/auth/me'&&requestSessionKind(c.req.raw)&&found.kind!==requestSessionKind(c.req.raw)))throw new ApiError(401,'Em cần đăng nhập lại.');if(found.kind==='teacher'&&!/(?:^|;\s*)ic3_teacher_session=/.test(c.req.header('Cookie')||''))c.header('Set-Cookie',sessionCookie(token!,config.appOrigin,false,'teacher'));return found;}
 async function issue(c:Context,kind:'teacher'|'student',id:string,credentialHash:string,subject:string,window:string){const token=randomToken();await db.rpc('auth_create_session',{p_kind:kind,p_actor_id:id,p_token_hash:await tokenHash(token),p_credential_hash:credentialHash,p_login_subject:subject,p_login_window:window});c.header('Set-Cookie',sessionCookie(token,config.appOrigin,false,kind));}
 app.post('/api/auth/login',async c=>{
  const input=await body(c),username=text(input.username,80).trim(),password=text(input.password,1024);
  if(!username||!password)throw new ApiError(400,'Hãy nhập tên đăng nhập và mật khẩu.');
  const subject='teacher:'+await tokenHash(username);
  const limit=await db.rpc<{allowed:boolean;window:string}>('auth_rate_check',{p_subject:subject,p_max:10});
  if(!limit.allowed)throw new ApiError(429,'Bạn thử lại sau ít phút nhé.');
  const user=await db.rpc<{id:string;passwordHash:string;displayName:string;mustChangePassword:boolean}|null>('auth_teacher_lookup',{p_username:username});
  const verified=await verifySecret(password,user?.passwordHash||dummyHash,config.secretPepper);
  if(!user||!verified)throw new ApiError(401,'Sai tên đăng nhập hoặc mật khẩu');
  await issue(c,'teacher',user.id,user.passwordHash,subject,limit.window);return c.json({displayName:user.displayName,mustChangePassword:user.mustChangePassword});
 });
 app.get('/api/auth/me',async c=>c.json(await actor(c)));
 app.get('/api/public/classes',async c=>jsonWithEtag(c,await db.rpc('public_classes',{})));
 app.get('/api/public/classes/:id/students',async c=>{if(!uuid(c.req.param('id')))throw new ApiError(400,'Lớp chưa hợp lệ.');return jsonWithEtag(c,await db.rpc('login_roster',{p_class_id:c.req.param('id')}));});
 app.post('/api/student/login',async c=>{
  const input=await body(c);if(!uuid(input.studentId)||(input.pin!==undefined&&(typeof input.pin!=='string'||!/^\d{4}$/.test(input.pin))))throw new ApiError(400,'Hãy chọn tên và nhập mã PIN gồm 4 số.');
  const studentId=input.studentId.toLowerCase();
  const subject='student:'+studentId;
  const limit=await db.rpc<{allowed:boolean;window:string}>('auth_rate_check',{p_subject:subject,p_max:5});
  if(!limit.allowed)throw new ApiError(429,'Em thử lại sau ít phút nhé');
  if(input.pin===undefined){
   const raw=randomToken();
   const result=await db.rpc('roster_login',{p_student_id:studentId,p_token_hash:await tokenHash(raw),p_window:limit.window});
   c.header('Set-Cookie',sessionCookie(raw,config.appOrigin));
   return c.json(result);
  }
  const student=await db.rpc<{id:string;classId:string;fullName:string;pinHash:string}|null>('auth_student_lookup',{p_student_id:studentId});
  const verified=await verifySecret(input.pin,student?.pinHash||dummyHash,config.secretPepper);
  if(!student||!verified)throw new ApiError(401,'Sai mã PIN');
  await issue(c,'student',student.id,student.pinHash,subject,limit.window);return c.json({fullName:student.fullName,classId:student.classId});
 });
 app.post('/api/classes/:id/pins/reset',async c=>{
  const user=await actor(c);if(user.kind!=='teacher'||user.mustChangePassword)throw new ApiError(403,'Bạn không có quyền truy cập.');
  const input=await body(c),rawIds=input.studentIds;
  let customPin:string|undefined;
  if(input.pin!==undefined&&input.pin!==''){
   if(typeof input.pin!=='string'||!/^\d{4}$/.test(input.pin))throw new ApiError(400,'Mã PIN phải gồm đúng 4 chữ số.');
   customPin=input.pin;
  }
  if(!uuid(c.req.param('id'))||!Array.isArray(rawIds)||rawIds.length<1||rawIds.length>20||!rawIds.every(uuid))throw new ApiError(400,'Hãy chọn từ 1 đến 20 học sinh cần cấp lại PIN.');
  const ids=(rawIds as string[]).map(id=>id.toLowerCase());
  if(new Set(ids).size!==ids.length)throw new ApiError(400,'Danh sách học sinh bị trùng.');
  const token=await tokenHash(requestSessionToken(c.req.raw)!);
  await db.rpc('teacher_can_manage_class',{p_token_hash:token,p_class_id:c.req.param('id')});
  const pins=await Promise.all(ids.map(async studentId=>{const pin=customPin??generatePin();return {studentId,pin,pinHash:await hashSecret(pin,config.secretPepper)};}));
  const rows=await db.rpc<{studentId:string;fullName:string}[]>('teacher_reset_pins',{p_token_hash:token,p_class_id:c.req.param('id'),p_pins:pins.map(({studentId,pinHash})=>({studentId,pinHash}))});
  return c.json(rows.map(row=>({...row,pin:pins.find(p=>p.studentId===row.studentId)!.pin})));
 });
 app.post('/api/auth/logout',async c=>{
  const cookie=c.req.header('Cookie'),token=requestSessionToken(c.req.raw),requested=requestSessionKind(c.req.raw);
  const found=token?await db.rpc<Actor|null>('auth_session',{p_token_hash:await tokenHash(token)}):null;
  const kind=requested??found?.kind??'student';
  if(found&&found.kind===kind){
   await db.rpc('auth_logout',{p_token_hash:await tokenHash(token!)});
   if(kind==='teacher'&&token===sessionToken(cookie,'student'))c.header('Set-Cookie',sessionCookie('',config.appOrigin,true),{append:true});
  }
  c.header('Set-Cookie',sessionCookie('',config.appOrigin,true,kind),{append:true});
  return c.body(null,204);
 });
 app.post('/api/auth/change-password',async c=>{
  const user=await actor(c);if(user.kind!=='teacher')throw new ApiError(403,'Bạn không có quyền truy cập.');
  const input=await body(c),oldPassword=text(input.oldPassword,1024),newPassword=text(input.newPassword,1024);
  if(newPassword.length<8||newPassword===oldPassword)throw new ApiError(400,'Mật khẩu mới cần ít nhất 8 ký tự và khác mật khẩu cũ.');
  const secret=await db.rpc<{passwordHash:string}>('auth_current_secret',{p_token_hash:await tokenHash(requestSessionToken(c.req.raw)!)});
  if(!await verifySecret(oldPassword,secret.passwordHash,config.secretPepper))throw new ApiError(401,'Mật khẩu cũ chưa đúng.');
  await db.rpc('auth_change_password',{p_token_hash:await tokenHash(requestSessionToken(c.req.raw)!),p_previous_hash:secret.passwordHash,p_new_hash:await hashSecret(newPassword,config.secretPepper)});return c.body(null,204);
 });
 app.get('/api/teacher/overview',async c=>{const user=await actor(c);if(user.kind!=='teacher'||user.mustChangePassword)throw new ApiError(403,user.mustChangePassword?'Bạn cần đổi mật khẩu trước khi tiếp tục.':'Bạn không có quyền truy cập.');return c.json(await db.rpc('teacher_overview',{p_token_hash:await tokenHash(requestSessionToken(c.req.raw)!)}));});
}
