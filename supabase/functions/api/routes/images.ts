import type {Context,Hono} from 'hono';
import type {ApiConfig,ApiDb} from '../../_shared/db.ts';
import {sessionToken,tokenHash} from '../../_shared/session.ts';
import {ApiError} from './auth.ts';
import {detectImageMime,isStableMediaPath,saveImageBytes,signedImageUrl} from '../forms/media.ts';

interface SessionActor{kind:'teacher'|'student';id:string;schoolId:string;mustChangePassword?:boolean}
const MAX_UPLOAD_BYTES=2*1024*1024;
const MAX_MULTIPART_BYTES=MAX_UPLOAD_BYTES+64*1024;

export function registerImages(app:Hono,{db,config,fetchFn=fetch}:{db:ApiDb;config:ApiConfig;fetchFn?:typeof fetch}){
 async function session(c:Context){
  const token=sessionToken(c.req.header('Cookie'));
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
  try{form=await c.req.formData();}catch{throw new ApiError(400,'Tệp ảnh tải lên chưa hợp lệ.');}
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
  if(!isStableMediaPath(path))throw new ApiError(400,'Đường dẫn ảnh chưa hợp lệ.');
  const allowed=await db.rpc<boolean>('teacher_media_allowed',{p_actor_id:actor.id,p_path:path});
  if(!allowed)throw new ApiError(404,'Không tìm thấy ảnh được phép xem.');
  try{return c.json({url:await signedImageUrl(path,config,fetchFn)});}
  catch(error){throw new ApiError(503,error instanceof Error?error.message:'Chưa mở được ảnh.');}
 });
}
