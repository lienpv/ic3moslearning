import {it,expect} from 'vitest';
import {createApi} from '../../functions/api/app';
import type {ApiDb} from '../../functions/_shared/db';
import {createStudentTransport} from '../../../apps/web/src/lib/offlineSession';
import {ApiError} from '../../../apps/web/src/lib/api';
it('rejects expected-owner mismatch inside every data request even when a warm gate saw an earlier cookie owner',async()=>{
 let actor={kind:'student',schoolId:'school',id:'A'},calls:string[]=[];
 const db:ApiDb={async rpc<T>(name:string):Promise<T>{calls.push(name);if(name==='auth_session')return actor as T;if(name==='student_topics')return [] as T;throw Error('A data RPC must not run after the owner changed');}};
 const app=createApi({db,config:{appOrigin:'https://study.example',supabaseUrl:'unused',serviceRoleKey:'unused',secretPepper:'unused'}});
 const gate=createStudentTransport('school/A',async(path,method,data,owner)=>{const response=await app.request(path,{method,headers:{Origin:'https://study.example',Cookie:'ic3_session='+'a'.repeat(64),'Content-Type':'application/json','X-Study-Owner':owner},...(method==='GET'?{}:{body:JSON.stringify(data)})});const value=await response.json();if(!response.ok)throw new ApiError(response.status,value.error);return value;});
 await gate.send('/api/student/topics','GET',{});actor={...actor,id:'B'};calls=[];
 await expect(gate.send('/api/student/topics','GET',{})).rejects.toMatchObject({status:401});expect(calls).not.toContain('student_topics');
 for(const [method,path]of [['POST','/api/student/topics/t1/start'],['PUT','/api/student/drafts/t1'],['POST','/api/student/attempts']]){
  calls=[];const response=await app.request(path,{method,headers:{Origin:'https://study.example',Cookie:'ic3_session='+'a'.repeat(64),'Content-Type':'application/json','X-Study-Owner':'school/A'},body:JSON.stringify({fresh:true,attemptId:crypto.randomUUID()})});expect(response.status).toBe(401);expect(calls).toEqual(['auth_session']);
 }
});