import {expect,it} from 'vitest';
import {createApi} from '../../functions/api/app';

const origin='https://school.example';
it('uses request receipts for topic creation and requires versions for mutation',async()=>{
 const calls:{name:string;args:Record<string,unknown>}[]=[];
 const app=createApi({db:{async rpc<T>(name:string,args:Record<string,unknown>):Promise<T>{calls.push({name,args});if(name==='teacher_topic_create')return{id:'gv42',version:1,questions:0} as T;if(name==='teacher_topic_update')return{version:2} as T;throw Error('Unexpected RPC '+name);}},config:{appOrigin:origin,supabaseUrl:'https://db.example',serviceRoleKey:'service-key',secretPepper:'x'.repeat(40)}});
 const cookie='ic3_session='+'d'.repeat(64),requestId=crypto.randomUUID(),createBody={requestId,khoi:4,chude:'Mạng',test:'Bài 1'};
 for(let i=0;i<2;i++){
  const response=await app.request(origin+'/api/teacher/topics',{method:'POST',headers:{Origin:origin,Cookie:cookie,'Content-Type':'application/json'},body:JSON.stringify(createBody)});
  expect(response.status).toBe(201);expect(await response.json()).toMatchObject({id:'gv42'});
 }
 expect(calls).toHaveLength(2);expect(calls[0].args.p_request_id).toBe(requestId);expect(calls[0].args.p_fingerprint).toBe(calls[1].args.p_fingerprint);
 const update=await app.request(origin+'/api/teacher/topics/gv42',{method:'PUT',headers:{Origin:origin,Cookie:cookie,'Content-Type':'application/json'},body:JSON.stringify({version:1,test:'Bài 2'})});
 expect(update.status).toBe(204);expect(update.headers.get('ETag')).toBe('"2"');expect(calls[2].args.p_expected_version).toBe(1);
});
