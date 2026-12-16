export function readDeployedSecretDigest(value:unknown,name:string):string{
 const items=Array.isArray(value)?value:value&&typeof value==='object'&&'secrets'in value?(value as {secrets:unknown}).secrets:null;
 if(!Array.isArray(items))throw Error('Secret metadata unavailable');
 const row=items.find(v=>v&&typeof v==='object'&&v.name===name);const digest=row?.digest??row?.value;
 if(typeof digest!=='string'||!/^[a-f0-9]{64}$/.test(digest))throw Error('Secret digest unavailable');return digest;
}
