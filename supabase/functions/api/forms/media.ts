type StorageConfig={supabaseUrl:string;serviceRoleKey:string};

const MAX_FORM_IMAGE_BYTES=5*1024*1024;
const hex=(bytes:Uint8Array)=>Array.from(bytes,value=>value.toString(16).padStart(2,'0')).join('');
const validActor=(value:string)=>/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(value);

export function detectImageMime(bytes:Uint8Array):'image/png'|'image/jpeg'|'image/webp'|'image/gif'|null{
 if(bytes.length>=24&&bytes[0]===0x89&&bytes[1]===0x50&&bytes[2]===0x4e&&bytes[3]===0x47&&bytes[4]===0x0d&&bytes[5]===0x0a&&bytes[6]===0x1a&&bytes[7]===0x0a&&
  String.fromCharCode(...bytes.subarray(12,16))==='IHDR'&&new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength).getUint32(16)>0&&new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength).getUint32(20)>0)return 'image/png';
 if(bytes.length>=4&&bytes[0]===0xff&&bytes[1]===0xd8&&bytes[2]===0xff&&bytes.at(-2)===0xff&&bytes.at(-1)===0xd9)return 'image/jpeg';
 if(bytes.length>=30&&String.fromCharCode(...bytes.subarray(0,4))==='RIFF'&&String.fromCharCode(...bytes.subarray(8,12))==='WEBP'&&new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength).getUint32(4,true)+8<=bytes.length)return 'image/webp';
 if(bytes.length>=14&&['GIF87a','GIF89a'].includes(String.fromCharCode(...bytes.subarray(0,6)))&&bytes.at(-1)===0x3b&&
  (bytes[6]!==0||bytes[7]!==0)&&(bytes[8]!==0||bytes[9]!==0))return 'image/gif';
 return null;
}

export function isStableMediaPath(value:unknown):value is string{
 return typeof value==='string'&&/^teacher\/[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}\/[a-f0-9]{64}$/i.test(value);
}

export async function saveImageBytes(bytes:Uint8Array<ArrayBuffer>,actorId:string,config:StorageConfig,fetchFn:typeof fetch=fetch):Promise<string>{
 if(!validActor(actorId)||bytes.length<1||bytes.length>MAX_FORM_IMAGE_BYTES)throw Error('Ảnh chưa hợp lệ hoặc vượt giới hạn.');
 const mime=detectImageMime(bytes);
 if(!mime)throw Error('Định dạng ảnh chưa được hỗ trợ.');
 const digest=hex(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)));
 const path='teacher/'+actorId.toLowerCase()+'/'+digest;
 const url=new URL('/storage/v1/object/ic3-quiz-media/'+path.split('/').map(encodeURIComponent).join('/'),config.supabaseUrl);
 const response=await fetchFn(url,{method:'POST',headers:{apikey:config.serviceRoleKey,Authorization:'Bearer '+config.serviceRoleKey,'Content-Type':mime,'x-upsert':'false'},body:new Blob([bytes],{type:mime}),signal:AbortSignal.timeout(10000)});
 if(!response.ok){
  const error=await response.json().catch(()=>({})) as {error?:string};
  if(response.status!==409&&!(response.status===400&&error.error==='Duplicate'))throw Error('Chưa lưu được ảnh. Hãy thử lại.');
 }
 return path;
}

export async function signedImageUrl(path:string,config:StorageConfig,fetchFn:typeof fetch=fetch):Promise<string>{
 const target=new URL('/storage/v1/object/sign/ic3-quiz-media/'+path.split('/').map(encodeURIComponent).join('/'),config.supabaseUrl);
 const response=await fetchFn(target,{method:'POST',headers:{apikey:config.serviceRoleKey,Authorization:'Bearer '+config.serviceRoleKey,'Content-Type':'application/json'},body:JSON.stringify({expiresIn:300}),signal:AbortSignal.timeout(8000)});
 if(!response.ok)throw Error('Chưa mở được ảnh. Hãy thử lại.');
 const result=await response.json() as {signedURL?:unknown};
 if(typeof result.signedURL!=='string')throw Error('Chưa mở được ảnh. Hãy thử lại.');
 return new URL('/storage/v1'+result.signedURL,config.supabaseUrl).href;
}
