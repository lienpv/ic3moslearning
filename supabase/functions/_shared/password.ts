const enc=new TextEncoder();
const hex=(bytes:Uint8Array)=>Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');
const unhex=(text:string)=>Uint8Array.from(text.match(/../g)!,v=>parseInt(v,16));
async function derive(plain:string,pepper:string,salt:Uint8Array<ArrayBuffer>):Promise<Uint8Array>{
  if(pepper.length<32)throw Error('SECRET_PEPPER must contain at least 32 characters');
  const hmac=await crypto.subtle.importKey('raw',enc.encode(pepper),{name:'HMAC',hash:'SHA-256'},false,['sign']);
  const protectedSecret=await crypto.subtle.sign('HMAC',hmac,enc.encode(plain));
  const key=await crypto.subtle.importKey('raw',protectedSecret,'PBKDF2',false,['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({name:'PBKDF2',hash:'SHA-256',salt,iterations:600000},key,256));
}
export async function hashSecret(plain:string,pepper:string):Promise<string>{
  const salt=crypto.getRandomValues(new Uint8Array(16)),hash=await derive(plain,pepper,salt);
  return `ic3-pbkdf2$1$600000$${hex(salt)}$${hex(hash)}`;
}
export async function verifySecret(plain:string,encoded:string,pepper:string):Promise<boolean>{
  const parts=/^ic3-pbkdf2\$1\$600000\$([a-f0-9]{32})\$([a-f0-9]{64})$/.exec(encoded);
  if(!parts)return false;
  const actual=await derive(plain,pepper,unhex(parts[1])),expected=unhex(parts[2]);
  let difference=0;for(let i=0;i<expected.length;i++)difference|=expected[i]^actual[i];
  return difference===0;
}
