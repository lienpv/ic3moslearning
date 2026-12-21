import {expect,it} from 'vitest';
import {createApi} from '../../functions/api/app';

const origin='https://school.example',classId='a6ea3f53-5fc0-4224-a88a-09d586bf7a20',studentId='b6ea3f53-5fc0-4224-a88a-09d586bf7a20';
const existing={id:'c6ea3f53-5fc0-4224-a88a-09d586bf7a20',day:'2026-10-12',n:1,slot:'S1',periods:1,makeUpFor:null,absent:[],unknown:[],source:'web',savedAt:1};
function setup(receipt:unknown|null=null,receiptError?:string){
 const calls:{name:string;args:Record<string,unknown>}[]=[];
 const app=createApi({db:{async rpc<T>(name:string,args:Record<string,unknown>):Promise<T>{calls.push({name,args});if(name==='teacher_attendance_write_receipt_get'){if(receiptError)throw Error(receiptError);return receipt as T;}if(name==='teacher_attendance_get')return{locked:true,students:[],sessions:[existing]} as T;if(name==='teacher_attendance_write')return{n:2,sessions:[existing]} as T;throw Error('Unexpected RPC '+name);}},config:{appOrigin:origin,supabaseUrl:'https://db.example',serviceRoleKey:'service-key',secretPepper:'x'.repeat(40)}});
 return {app,calls};
}
const request=(app:ReturnType<typeof createApi>,body:Record<string,unknown>)=>app.request(origin+'/api/teacher/classes/'+classId+'/attendance',{method:'PUT',headers:{Origin:origin,Cookie:'ic3_session='+'a'.repeat(64),'Content-Type':'application/json'},body:JSON.stringify(body)});

it('rejects invalid period counts without a slot and slot overlaps before writing',async()=>{
 const {app,calls}=setup();
 expect((await request(app,{day:'2026-10-12',n:0,slot:'',periods:3,makeUpFor:null,absent:[],off:[],supplement:[]})).status).toBe(400);
 expect((await request(app,{day:'2026-10-12',n:0,slot:'S1',periods:1,makeUpFor:null,absent:[],off:[],supplement:[]})).status).toBe(400);
 expect(calls.some(call=>call.name==='teacher_attendance_write')).toBe(false);
});
it('accepts a no-slot two-period session and sends a stable write receipt fingerprint',async()=>{
 const {app,calls}=setup(),requestId=crypto.randomUUID();
 const response=await request(app,{requestId,day:'2026-10-12',n:0,slot:'',periods:2,makeUpFor:null,absent:[studentId],off:[],supplement:[]});
 expect(response.status).toBe(200);expect(await response.json()).toMatchObject({n:2});
 const write=calls.find(call=>call.name==='teacher_attendance_write')!;
 expect(write.args).toMatchObject({p_request_id:requestId,p_class_id:classId,p_day:'2026-10-12',p_slot:'',p_periods:2,p_absent:[studentId]});
 expect(write.args.p_fingerprint).toMatch(/^[a-f0-9]{64}$/);
});
it('replays a saved request before overlap validation and rejects a reused ID with different content',async()=>{
 const requestId=crypto.randomUUID(),body={requestId,day:'2026-10-12',n:0,slot:'S1',periods:1,makeUpFor:null,absent:[],off:[],supplement:[]};
 const saved={n:2,sessions:[existing]},replay=setup(saved);
 expect(await(await request(replay.app,body)).json()).toEqual(saved);
 expect(replay.calls.map(call=>call.name)).toEqual(['teacher_attendance_write_receipt_get']);
 const mismatch=setup(null,'CONFLICT');
 expect((await request(mismatch.app,body)).status).toBe(409);
 expect(mismatch.calls.map(call=>call.name)).toEqual(['teacher_attendance_write_receipt_get']);
});
it('requires a valid date, distinct IDs, and a teacher session',async()=>{
 const {app,calls}=setup();
 expect((await request(app,{day:'2026-02-31',n:0,slot:'',periods:1,makeUpFor:null,absent:[],off:[],supplement:[]})).status).toBe(400);
 expect((await request(app,{day:'2026-10-12',n:0,slot:'',periods:1,makeUpFor:null,absent:[studentId,studentId],off:[],supplement:[]})).status).toBe(400);
 expect((await app.request(origin+'/api/teacher/classes/'+classId+'/attendance',{headers:{}})).status).toBe(401);
 expect(calls).toHaveLength(0);
});
