import type {Hono,Context} from 'hono';
import type {ApiConfig,ApiDb} from '../../_shared/db.ts';
import {requestSessionToken,tokenHash} from '../../_shared/session.ts';
import {ApiError} from './auth.ts';
import {normalizeForm} from '../forms/normalize.ts';
import {readForm,storeImage,sealPreview,openPreview} from '../forms/source.ts';
interface SourceContext{actorId:string;sourceTopicId:string;formId:string;title:string;targetId:string;copied:boolean;etag:string}
async function body(c:Context):Promise<Record<string,unknown>>{
 try{const reader=c.req.raw.body?.getReader(),parts:Uint8Array[]=[];let size=0;if(reader)for(;;){const {value,done}=await reader.read();if(done)break;size+=value.length;if(size>2*1024*1024){await reader.cancel();throw Error();}parts.push(value);}const bytes=new Uint8Array(size);let at=0;for(const p of parts){bytes.set(p,at);at+=p.length;}const result=JSON.parse(new TextDecoder().decode(bytes));if(!result||typeof result!=='object'||Array.isArray(result))throw Error();return result;
 }catch{throw new ApiError(400,'Thông tin nhập Forms chưa hợp lệ hoặc vượt giới hạn.');}
}
export function registerFormsImport(app:Hono,{db,config,fetchFn=fetch}:{db:ApiDb;config:ApiConfig;fetchFn?:typeof fetch}){
 async function session(c:Context){const value=requestSessionToken(c.req.raw);if(!value)throw new ApiError(401,'Bạn cần đăng nhập lại.');return tokenHash(value);}
 const topic=(c:Context)=>{const id=c.req.param('id');if(!id||id.length>200)throw new ApiError(400,'Mã bộ đề chưa hợp lệ.');return id;};
 app.get('/api/teacher/forms/config',async c=>{await db.rpc('teacher_forms_context',{p_token_hash:await session(c),p_topic_id:null});return c.json({clientId:config.googleFormsClientId||null});});
 app.post('/api/teacher/topics/:id/forms/preview',async c=>{
  const sessionHash=await session(c),id=topic(c),input=await body(c);
  const ctx=await db.rpc<SourceContext>('teacher_forms_context',{p_token_hash:sessionHash,p_topic_id:id});
  if(typeof input.accessToken!=='string'||!input.accessToken||input.accessToken.length>8192)throw new ApiError(400,'Hãy kết nối tài khoản Google trước.');
  let raw:Record<string,unknown>;try{raw=await readForm(ctx.formId,input.accessToken,fetchFn);}catch(e){throw new ApiError(400,(e as Error).message);}
  const normalized=normalizeForm(raw),paths=new Map<string,string>();
  if(normalized.media.length>40)normalized.issues.push({itemId:'',message:'Form có hơn 40 ảnh; cần chia nhỏ trước khi nhập.'});
  if(!normalized.issues.length){for(let i=0;i<normalized.media.length;i+=3){await Promise.all(normalized.media.slice(i,i+3).map(async uri=>{try{paths.set(uri,await storeImage(uri,ctx.actorId,config,fetchFn));}catch{normalized.issues.push({itemId:'',message:'Có ảnh chưa tải/lưu được. Hãy kiểm tra quyền và thử đọc lại Forms.'});}}));}}
  const questions=normalized.questions.map(q=>({...q,body:q.body+(q.description?'\n\n'+q.description:''),image:q.image?paths.get(q.image)||null:null,options:q.options.map(o=>({...o,image:o.image?paths.get(o.image)||null:null}))}));
  const data={formId:ctx.formId,sourceTitle:normalized.title,revision:typeof raw.revisionId==='string'?raw.revisionId:null,rawTotal:normalized.rawTotal,questions};
  // Preview does not change topics/questions. Revalidate actor after potentially slow Google reads.
  const current=await db.rpc<SourceContext>('teacher_forms_context',{p_token_hash:sessionHash,p_topic_id:id});if(current.etag!==ctx.etag)throw Error('CONFLICT');
  let preview=normalized.issues.length?null:await sealPreview({previewId:crypto.randomUUID(),sessionHash,actorId:ctx.actorId,sourceTopicId:id,expectedEtag:ctx.etag,expiresAt:Date.now()+15*60*1000,data},config.secretPepper);
  if(preview&&preview.length>1900000){preview=null;normalized.issues.push({itemId:'',message:'Nội dung bộ đề quá lớn cho một lần nhập. Hãy chia thành các Forms nhỏ hơn.'});}
  const publicQuestions=await Promise.all(questions.map(async q=>({...q,image:await signed(q.image),options:await Promise.all(q.options.map(async o=>({...o,image:await signed(o.image)})))})));
  return c.json({preview,sourceTitle:normalized.title,copied:ctx.copied,questions:publicQuestions,issues:normalized.issues,rawTotal:normalized.rawTotal,skippedIdentity:normalized.skippedIdentity,media:paths.size});
 });
 async function signed(path:string|null){if(!path)return null;const response=await fetchFn(new URL('/storage/v1/object/sign/ic3-quiz-media/'+path,config.supabaseUrl),{method:'POST',headers:{apikey:config.serviceRoleKey,Authorization:'Bearer '+config.serviceRoleKey,'Content-Type':'application/json'},body:JSON.stringify({expiresIn:900}),signal:AbortSignal.timeout(8000)});if(!response.ok)throw new ApiError(503,'Chưa mở được ảnh xem trước. Hãy đọc lại Forms.');const data=await response.json();if(typeof data.signedURL!=='string')throw new ApiError(503,'Chưa mở được ảnh xem trước.');return new URL('/storage/v1'+data.signedURL,config.supabaseUrl).href;}
 app.post('/api/teacher/topics/:id/forms/commit',async c=>{
  const sessionHash=await session(c),id=topic(c),input=await body(c);if(typeof input.preview!=='string')throw new ApiError(400,'Hãy đọc Forms để xem trước trước khi nhập.');
  let data:Record<string,any>;try{data=await openPreview(input.preview,config.secretPepper,sessionHash);}catch(e){throw new ApiError(400,(e as Error).message);}
  if(data.sourceTopicId!==id)throw new ApiError(400,'Bản xem trước không thuộc bộ đề này.');
  return c.json(await db.rpc('teacher_forms_commit',{p_token_hash:sessionHash,p_preview_id:data.previewId,p_preview_hash:await tokenHash(input.preview),p_source_topic:id,p_expected_etag:data.expectedEtag,p_data:data.data}));
 });
}
