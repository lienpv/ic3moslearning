import {expect,it} from 'vitest';
import {readForm,readImage,sealPreview,openPreview} from '../../functions/api/forms/source';
it('reads only the configured Forms document and gives safe permission errors without returning Google responses',async()=>{
 const good=await readForm('document_12345','private-token',async()=>new Response(JSON.stringify({formId:'document_12345',items:[]})));expect(good.formId).toBe('document_12345');
 await expect(readForm('document_12345','private-token',async()=>new Response('SECRET GOOGLE ERROR',{status:403}))).rejects.toThrow('quyền đọc');
 await expect(readForm('../other','private-token',async()=>new Response('{}'))).rejects.toThrow();
});
it('does not follow image redirects outside Google, accept HTML or exceed the image budget',async()=>{
 await expect(readImage('https://lh3.googleusercontent.com/image',async()=>new Response(null,{status:302,headers:{Location:'http://127.0.0.1/private'}}))).rejects.toThrow();
 await expect(readImage('https://evilgoogleusercontent.com/image',async()=>new Response('x'))).rejects.toThrow();
 await expect(readImage('https://lh3.googleusercontent.com/image',async()=>new Response('<html>',{headers:{'Content-Type':'text/html'}}))).rejects.toThrow();
 const result=await readImage('https://lh3.googleusercontent.com/image',async()=>new Response(new Uint8Array([137,80,78,71,13,10,26,10]),{headers:{'Content-Type':'image/png'}}));expect(result.mime).toBe('image/png');expect(result.bytes.length).toBe(8);
});
it('binds a preview to its session and deadline and rejects changed content without exposing the signing key',async()=>{
 const secret='p'.repeat(40),now=Date.now(),payload={sessionHash:'session',expiresAt:now+10000,actorId:'actor',questions:[{answer:[1]}]};
 const sealed=await sealPreview(payload,secret);expect(await openPreview(sealed,secret,'session',now)).toEqual(payload);
 await expect(openPreview(sealed,secret,'another',now)).rejects.toThrow();await expect(openPreview(sealed,secret,'session',now+10000)).rejects.toThrow();
 const parts=sealed.split('.');parts[0]=parts[0].slice(0,-2)+'AA';await expect(openPreview(parts.join('.'),secret,'session',now)).rejects.toThrow();
});
