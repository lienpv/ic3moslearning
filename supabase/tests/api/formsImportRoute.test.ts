import {expect,it} from 'vitest';
import {createApi} from '../../functions/api/app';
import type {ApiDb} from '../../functions/_shared/db';
import {openPreview} from '../../functions/api/forms/source';
const origin='http://localhost:5173',config={appOrigin:origin,secretPepper:'x'.repeat(40),supabaseUrl:'http://127.0.0.1:65421',serviceRoleKey:'test',googleFormsClientId:'client.apps.googleusercontent.com'};
const form={formId:'synthetic_form_12345',revisionId:'r1',info:{title:'Forms thử'},settings:{quizSettings:{isQuiz:true}},items:[{itemId:'1a',title:'Câu thử',questionItem:{question:{required:true,choiceQuestion:{type:'RADIO',options:[{value:'A'},{value:'B'}]},grading:{pointValue:10,correctAnswers:{answers:[{value:'B'}]}}}}}]};
function fixture(source:unknown=form){let writes=0;const db:ApiDb={async rpc<T>(name:string,_args:Record<string,unknown>){if(name==='teacher_forms_context')return {actorId:'teacher1',sourceTopicId:'topic',formId:form.formId,etag:'etag',copied:false,targetId:'topic'} as T;if(name==='teacher_forms_commit'){writes++;return {topicId:'topic',questions:1,ready:false} as T;}throw Error('UNAUTHENTICATED');}};const app=createApi({db,config,formsFetch:async()=>new Response(JSON.stringify(source))});
 const call=(path:string,data:unknown,cookie='ic3_session='+'a'.repeat(64))=>app.request(path,{method:'POST',headers:{Origin:origin,Cookie:cookie,'Content-Type':'application/json'},body:JSON.stringify(data)});return {call,get writes(){return writes;}};}
it('previews without writing, signs source-bound content and confirms only the signed result',async()=>{const f=fixture();
 const response=await f.call('/api/teacher/topics/topic/forms/preview',{accessToken:'GOOGLE_TOKEN_PRIVATE'});expect(response.status).toBe(200);const preview=await response.json();expect(f.writes).toBe(0);expect(preview.questions[0].answer).toEqual([1]);expect(JSON.stringify(preview)).not.toContain('GOOGLE_TOKEN_PRIVATE');
 const {tokenHash}=await import('../../functions/_shared/session');expect((await openPreview(preview.preview,config.secretPepper,await tokenHash('a'.repeat(64)))).data.formId).toBe(form.formId);
 const result=await f.call('/api/teacher/topics/topic/forms/commit',{preview:preview.preview,questions:[]});expect(result.status).toBe(200);expect(f.writes).toBe(1);
});
it('shows a source blocker instead of offering confirmation for an oversized signed preview',async()=>{
 const source={...form,items:Array.from({length:400},(_,i)=>({...form.items[0],itemId:i.toString(16),title:'X'.repeat(4000)}))};
 const f=fixture(source),response=await f.call('/api/teacher/topics/topic/forms/preview',{accessToken:'token'});expect(response.status).toBe(200);const p=await response.json();expect(p.preview).toBeNull();expect(p.issues.length).toBeGreaterThan(0);expect(f.writes).toBe(0);
});
it('requires a teacher cookie and rejects modified previews and route/source substitution',async()=>{const f=fixture();expect((await f.call('/api/teacher/topics/topic/forms/preview',{accessToken:'token'},'')).status).toBe(401);
 const p=await(await f.call('/api/teacher/topics/topic/forms/preview',{accessToken:'token'})).json();expect((await f.call('/api/teacher/topics/topic/forms/commit',{preview:p.preview+'a'})).status).toBe(400);
 expect((await f.call('/api/teacher/topics/another/forms/commit',{preview:p.preview})).status).toBe(400);expect(f.writes).toBe(0);
});
