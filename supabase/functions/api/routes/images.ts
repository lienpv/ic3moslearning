import type {Context,Hono} from 'hono';
import type {ApiConfig,ApiDb} from '../../_shared/db.ts';
import {requestSessionToken,tokenHash} from '../../_shared/session.ts';
import {ApiError} from './auth.ts';
import {detectImageMime,isStableMediaPath,saveImageBytes,signedImageUrl} from '../forms/media.ts';

interface SessionActor{kind:'teacher'|'student';id:string;schoolId:string;mustChangePassword?:boolean}
const MAX_UPLOAD_BYTES=2*1024*1024;
const MAX_MULTIPART_BYTES=MAX_UPLOAD_BYTES+64*1024;

export function registerImages(app:Hono,{db,config,fetchFn=fetch}:{db:ApiDb;config:ApiConfig;fetchFn?:typeof fetch}){
 async function session(c:Context){
  const token=requestSessionToken(c.req.raw);
  if(!token)throw new ApiError(401,'Bạn cần đăng nhập lại.');
  const hash=await tokenHash(token),actor=await db.rpc<SessionActor|null>('auth_session',{p_token_hash:hash});
  if(!actor)throw new ApiError(401,'Bạn cần đăng nhập lại.');
  if(actor.kind==='teacher'&&actor.mustChangePassword)throw new ApiError(403,'Bạn cần đổi mật khẩu trước khi tiếp tục.');
  return {hash,actor};
 }

 app.post('/api/teacher/images',async c=>{
  const {hash,actor}=await session(c);
  if(actor.kind!=='teacher')throw new ApiError(403,'Bạn không có quyền tải ảnh.');
  const declared=Number(c.req.header('Content-Length'));
  if(Number.isFinite(declared)&&declared>MAX_MULTIPART_BYTES)throw new ApiError(413,'Ảnh vượt quá giới hạn 2 MB.');
  let form:FormData;
  try{
   const reader=c.req.raw.body?.getReader(),chunks:Uint8Array[]=[];let size=0;
   if(reader)while(true){const {value,done}=await reader.read();if(done)break;size+=value.length;if(size>MAX_MULTIPART_BYTES){await reader.cancel();throw new ApiError(413,'Ảnh vượt quá giới hạn 2 MB.');}chunks.push(value);}
   const bytes=new Uint8Array(size);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.length;}
   form=await new Request(c.req.url,{method:'POST',headers:{'Content-Type':c.req.header('Content-Type')||''},body:bytes}).formData();
  }catch(e){if(e instanceof ApiError)throw e;throw new ApiError(400,'Tệp ảnh tải lên chưa hợp lệ.');}
  const entries=[...form.entries()];
  if(entries.length!==1||entries[0][0]!=='file'||!(entries[0][1] instanceof File))throw new ApiError(400,'Chỉ tải lên một tệp ảnh.');
  const file=entries[0][1] as File;
  if(file.size>MAX_UPLOAD_BYTES)throw new ApiError(413,'Ảnh vượt quá giới hạn 2 MB.');
  const bytes=new Uint8Array(await file.arrayBuffer()),mime=detectImageMime(bytes);
  if(!mime||file.type!==mime)throw new ApiError(400,'Tệp không phải PNG, JPEG, WebP hoặc GIF hợp lệ.');
  let path:string;
  try{path=await saveImageBytes(bytes,actor.id,config,fetchFn);}catch(error){throw new ApiError(503,error instanceof Error?error.message:'Chưa lưu được ảnh.');}
  const allowed=await db.rpc<boolean>('teacher_media_allowed',{p_actor_id:actor.id,p_path:path});
  if(!allowed)throw new ApiError(403,'Ảnh chưa được cấp quyền sử dụng.');
  return c.json({path},201);
 });

 app.get('/api/teacher/images',async c=>{
  const {actor}=await session(c),path=c.req.query('path');
  if(actor.kind!=='teacher')throw new ApiError(403,'Bạn không có quyền xem ảnh giáo viên.');
  if(!isStableMediaPath(path))throw new ApiError(400,'Đường dẫn ảnh chưa hợp lệ.');
  const allowed=await db.rpc<boolean>('teacher_media_allowed',{p_actor_id:actor.id,p_path:path});
  if(!allowed)throw new ApiError(404,'Không tìm thấy ảnh được phép xem.');
  try{return c.json({url:await signedImageUrl(path,config,fetchFn)});}
  catch(error){throw new ApiError(503,error instanceof Error?error.message:'Chưa mở được ảnh.');}
 });
 app.get('/api/student/images',async c=>{
  const {hash,actor}=await session(c),owner=c.req.header('X-Study-Owner'),path=c.req.query('path'),versionId=c.req.query('versionId');
  if(actor.kind!=='student'||owner!==actor.schoolId+'/'+actor.id)throw new ApiError(401,'Tài khoản đã thay đổi. Em đăng nhập lại đúng tài khoản để tiếp tục bài đã lưu.');
  if(!isStableMediaPath(path)||!versionId||!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(versionId))throw new ApiError(400,'Ảnh hoặc phiên bản bài chưa hợp lệ.');
  const allowed=await db.rpc<boolean>('student_media_allowed',{p_token_hash:hash,p_version_id:versionId,p_path:path});
  if(!allowed)throw new ApiError(404,'Không tìm thấy ảnh được phép xem.');
  try{return c.json({url:await signedImageUrl(path,config,fetchFn)});}catch{throw new ApiError(503,'Chưa mở được ảnh.');}
 });

}
