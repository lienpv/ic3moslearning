export async function tokenHash(token:string):Promise<string>{
 return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(token))),b=>b.toString(16).padStart(2,'0')).join('');
}
export function sessionToken(cookie:string|undefined):string|null{
 const values=(cookie||'').split(';').map(v=>v.trim()).filter(v=>v.startsWith('ic3_session='));
 if(values.length!==1)return null;const value=values[0].slice(12);return /^[a-f0-9]{64}$/.test(value)?value:null;
}
export function randomToken(){return Array.from(crypto.getRandomValues(new Uint8Array(32)),b=>b.toString(16).padStart(2,'0')).join('');}
export function sessionCookie(token:string,origin:string,logout=false){return `ic3_session=${logout?'':token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${logout?0:43200}${new URL(origin).protocol==='https:'?'; Secure':''}`;}
