const enc=new TextEncoder();
async function limited(response:Response,max:number):Promise<Uint8Array<ArrayBuffer>>{
 if(Number(response.headers.get('Content-Length'))>max){await response.body?.cancel();throw Error('Nguồn vượt giới hạn dung lượng.');}
 const reader=response.body?.getReader(),parts:Uint8Array[]=[];let size=0;if(reader)for(;;){const {value,done}=await reader.read();if(done)break;size+=value.length;if(size>max){await reader.cancel();throw Error('Nguồn vượt giới hạn dung lượng.');}parts.push(value);}
 const bytes=new Uint8Array(size);let offset=0;for(const part of parts){bytes.set(part,offset);offset+=part.length;}return bytes;
}
export async function readForm(id:string,token:string,fetchFn:typeof fetch=fetch):Promise<Record<string,unknown>>{
 if(!/^[A-Za-z0-9_-]{10,200}$/.test(id)||!token||token.length>8192||/[\r\n]/.test(token))throw Error('Thông tin kết nối Google chưa hợp lệ.');
 let response:Response;try{response=await fetchFn('https://forms.googleapis.com/v1/forms/'+id,{headers:{Authorization:'Bearer '+token},redirect:'error',signal:AbortSignal.timeout(12000)});}catch{throw Error('Chưa kết nối được Google Forms. Hãy thử lại.');}
 if(response.status===401)throw Error('Kết nối Google hết hạn. Hãy kết nối lại.');
 if(response.status===403||response.status===404)throw Error('Tài khoản Google chưa có quyền đọc Form này. Hãy chọn tài khoản có quyền chỉnh sửa.');
 if(!response.ok)throw Error('Google Forms đang bận. Hãy thử lại sau.');
 try{const data=JSON.parse(new TextDecoder().decode(await limited(response,4*1024*1024)));if(data?.formId!==id||!Array.isArray(data.items))throw Error();return data;}catch{throw Error('Dữ liệu Google Forms thiếu hoặc vượt giới hạn.');}
}
function imageUrl(raw:string){const url=new URL(raw);if(url.protocol!=='https:'||url.port||url.username||url.password||!(url.hostname==='googleusercontent.com'||url.hostname.endsWith('.googleusercontent.com')||url.hostname==='docs.google.com'))throw Error('Địa chỉ ảnh Google chưa hợp lệ.');return url.href;}
export async function readImage(raw:string,fetchFn:typeof fetch=fetch):Promise<{mime:string;bytes:Uint8Array<ArrayBuffer>}>{
 let url=imageUrl(raw);for(let i=0;i<4;i++){
  const response=await fetchFn(url,{redirect:'manual',signal:AbortSignal.timeout(8000)});
  if([301,302,303,307,308].includes(response.status)){const next=response.headers.get('Location');await response.body?.cancel();if(!next)throw Error('Ảnh chuyển hướng không hợp lệ.');url=imageUrl(new URL(next,url).href);continue;}
  const mime=response.headers.get('Content-Type')?.split(';')[0].toLowerCase();if(!response.ok||!mime||!['image/png','image/jpeg','image/webp','image/gif'].includes(mime)){await response.body?.cancel();throw Error('Không tải được ảnh Google hoặc định dạng chưa hỗ trợ.');}
  const bytes=await limited(response,5*1024*1024);if(!bytes.length)throw Error('Ảnh Google rỗng.');return {mime,bytes};
 }throw Error('Ảnh chuyển hướng quá nhiều lần.');
}
const b64=(v:Uint8Array)=>{let s='';for(let i=0;i<v.length;i+=8192)s+=String.fromCharCode(...v.subarray(i,i+8192));return btoa(s).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');};
const unb64=(v:string):Uint8Array<ArrayBuffer>=>Uint8Array.from(atob(v.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0));
async function key(secret:string){if(secret.length<32)throw Error('Missing signing configuration');return crypto.subtle.importKey('raw',enc.encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign','verify']);}
export async function sealPreview(data:unknown,secret:string):Promise<string>{const body=b64(enc.encode(JSON.stringify(data))),signature=await crypto.subtle.sign('HMAC',await key(secret),enc.encode('forms-preview:v1:'+body));return body+'.'+b64(new Uint8Array(signature));}
export async function openPreview(sealed:string,secret:string,session:string,now=Date.now()):Promise<Record<string,any>>{
 try{if(sealed.length>2*1024*1024)throw Error();const parts=sealed.split('.');if(parts.length!==2||!await crypto.subtle.verify('HMAC',await key(secret),unb64(parts[1]),enc.encode('forms-preview:v1:'+parts[0])))throw Error();
  const data=JSON.parse(new TextDecoder().decode(unb64(parts[0])));if(data?.sessionHash!==session||typeof data.expiresAt!=='number'||data.expiresAt<=now||data.expiresAt>now+20*60*1000)throw Error();return data;
 }catch{throw Error('Bản xem trước đã hết hạn hoặc thay đổi. Hãy đọc lại Forms.');}
}
export async function storeImage(raw:string,actor:string,config:{supabaseUrl:string;serviceRoleKey:string},fetchFn:typeof fetch=fetch):Promise<string>{
 const {bytes,mime}=await readImage(raw,fetchFn),digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join(''),path='teacher/'+actor+'/'+digest;
 const response=await fetchFn(new URL('/storage/v1/object/ic3-quiz-media/'+path,config.supabaseUrl),{method:'POST',headers:{apikey:config.serviceRoleKey,Authorization:'Bearer '+config.serviceRoleKey,'Content-Type':mime,'x-upsert':'false'},body:bytes,signal:AbortSignal.timeout(10000)});
 // Storage may return 400 Duplicate instead of 409. Check only its machine error, never forward the body.
 if(!response.ok){const error=await response.json().catch(()=>({}));if(response.status!==409&&!(response.status===400&&error.error==='Duplicate'))throw Error('Chưa lưu được ảnh. Hãy thử lại.');}
 return path;
}
