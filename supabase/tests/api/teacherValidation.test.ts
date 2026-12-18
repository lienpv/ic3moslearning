import {it,expect} from 'vitest';
import {createApi} from '../../functions/api/app';
const origin='http://localhost:5173',headers={Origin:origin,Cookie:'ic3_session='+'1'.repeat(64),'Content-Type':'application/json'};
const app=createApi({db:{async rpc<T>(){return {} as T;}},config:{appOrigin:origin,supabaseUrl:'unused',serviceRoleKey:'unused',secretPepper:'unused'}});
it('rejects impossible calendar dates/months before database reads',async()=>{
 expect((await app.request('/api/teacher/results?day=2026-02-30',{headers})).status).toBe(400);expect((await app.request('/api/teacher/stats/teaching/source?month=2026-13',{headers})).status).toBe(400);
});
it.each(['/api/teacher/assignments','/api/teacher/results','/api/teacher/stats/headcount-note'])('stops oversized JSON streams on %s',async endpoint=>{
 const bytes=new TextEncoder().encode(JSON.stringify({noise:'x'.repeat(600000)}));let position=0,cancelled=false;
 const stream=new ReadableStream<Uint8Array>({pull(controller){if(position>=bytes.length){controller.close();return;}controller.enqueue(bytes.slice(position,position+32768));position+=32768;},cancel(){cancelled=true;}});
 const request=new Request(origin+endpoint,{method:endpoint.endsWith('results')?'DELETE':'PUT',headers,body:stream,duplex:'half'} as RequestInit&{duplex:'half'});expect((await app.request(request)).status).toBe(400);expect(cancelled).toBe(true);expect(position).toBeLessThan(bytes.length);
});