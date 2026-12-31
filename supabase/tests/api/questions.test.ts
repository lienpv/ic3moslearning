import {expect,it,vi} from 'vitest';
import {createApi} from '../../functions/api/app';

const origin='https://school.example';
const validQuestion={qtype:'mc',body:'Chọn đúng',options:[{text:'A'},{text:'B'}],answer:[0],points:5};
function setup(){
 const calls:{name:string;args:Record<string,unknown>}[]=[];
 const app=createApi({db:{async rpc<T>(name:string,args:Record<string,unknown>):Promise<T>{calls.push({name,args});if(name==='teacher_question_create')return{id:'a6ea3f53-5fc0-4224-a88a-09d586bf7a20',version:2} as T;if(name==='teacher_questions_order')return{version:3} as T;if(name==='teacher_questions_import_from_bank')return{version:4,added:2,ids:['a6ea3f53-5fc0-4224-a88a-09d586bf7a20','b6ea3f53-5fc0-4224-a88a-09d586bf7a21']} as T;if(name==='teacher_questions_bulk_delete')return{version:5,deleted:2} as T;throw Error('Unexpected RPC '+name);}},config:{appOrigin:origin,supabaseUrl:'https://db.example',serviceRoleKey:'service-key',secretPepper:'x'.repeat(40)}});
 return {app,calls};
}

it('validates new question keys before RPC and sends an idempotency fingerprint',async()=>{
 const {app,calls}=setup(),requestId=crypto.randomUUID();
 const invalid=await app.request(origin+'/api/teacher/topics/gv1/questions',{method:'POST',headers:{Origin:origin,Cookie:'ic3_session='+'a'.repeat(64),'Content-Type':'application/json'},body:JSON.stringify({...validQuestion,answer:[0,1],version:1,requestId})});
 expect(invalid.status).toBe(400);expect(calls).toHaveLength(0);
 const response=await app.request(origin+'/api/teacher/topics/gv1/questions',{method:'POST',headers:{Origin:origin,Cookie:'ic3_session='+'a'.repeat(64),'Content-Type':'application/json'},body:JSON.stringify({...validQuestion,version:1,requestId})});
 expect(response.status).toBe(201);expect(response.headers.get('ETag')).toBe('"2"');
 expect(calls[0].name).toBe('teacher_question_create');expect(calls[0].args.p_request_id).toBe(requestId);expect(calls[0].args.p_fingerprint).toMatch(/^[a-f0-9]{64}$/);
});

it('rejects duplicate or malformed order identifiers without touching the database',async()=>{
 const {app,calls}=setup(),response=await app.request(origin+'/api/teacher/topics/gv1/questions/order',{method:'PUT',headers:{Origin:origin,Cookie:'ic3_session='+'b'.repeat(64),'Content-Type':'application/json'},body:JSON.stringify({version:1,ids:['a6ea3f53-5fc0-4224-a88a-09d586bf7a20','a6ea3f53-5fc0-4224-a88a-09d586bf7a20']})});
 expect(response.status).toBe(400);expect(calls).toHaveLength(0);
});

it('sends an expected content version for reordering',async()=>{
 const {app,calls}=setup(),response=await app.request(origin+'/api/teacher/topics/gv1/questions/order',{method:'PUT',headers:{Origin:origin,Cookie:'ic3_session='+'c'.repeat(64),'Content-Type':'application/json'},body:JSON.stringify({version:2,ids:['a6ea3f53-5fc0-4224-a88a-09d586bf7a20']})});
 expect(response.status).toBe(204);expect(response.headers.get('ETag')).toBe('"3"');expect(calls[0].args.p_expected_version).toBe(2);
});

it('validates and executes import-bank and bulk-delete with fingerprints and ETags',async()=>{
 const {app,calls}=setup(),requestId=crypto.randomUUID();
 const q1='a6ea3f53-5fc0-4224-a88a-09d586bf7a20',q2='b6ea3f53-5fc0-4224-a88a-09d586bf7a21';
 const badImport=await app.request(origin+'/api/teacher/topics/gv1/questions/import-bank',{method:'POST',headers:{Origin:origin,Cookie:'ic3_session='+'d'.repeat(64),'Content-Type':'application/json'},body:JSON.stringify({requestId,version:3,questionIds:[q1,q1]})});
 expect(badImport.status).toBe(400);expect(calls).toHaveLength(0);

 const okImport=await app.request(origin+'/api/teacher/topics/gv1/questions/import-bank',{method:'POST',headers:{Origin:origin,Cookie:'ic3_session='+'d'.repeat(64),'Content-Type':'application/json'},body:JSON.stringify({requestId,version:3,questionIds:[q1,q2]})});
 expect(okImport.status).toBe(201);expect(okImport.headers.get('ETag')).toBe('"4"');
 expect(calls[0].name).toBe('teacher_questions_import_from_bank');
 expect(calls[0].args.p_fingerprint).toMatch(/^[a-f0-9]{64}$/);

 const delReq=crypto.randomUUID();
 const badDel=await app.request(origin+'/api/teacher/topics/gv1/questions/bulk-delete',{method:'POST',headers:{Origin:origin,Cookie:'ic3_session='+'d'.repeat(64),'Content-Type':'application/json'},body:JSON.stringify({requestId:delReq,version:4,ids:[]})});
 expect(badDel.status).toBe(400);

 const okDel=await app.request(origin+'/api/teacher/topics/gv1/questions/bulk-delete',{method:'POST',headers:{Origin:origin,Cookie:'ic3_session='+'d'.repeat(64),'Content-Type':'application/json'},body:JSON.stringify({requestId:delReq,version:4,ids:[q1,q2]})});
 expect(okDel.status).toBe(200);expect(okDel.headers.get('ETag')).toBe('"5"');
 expect(calls[1].name).toBe('teacher_questions_bulk_delete');
 expect(calls[1].args.p_fingerprint).toMatch(/^[a-f0-9]{64}$/);
});
