import {beforeAll,afterAll,it,expect} from 'vitest';
import {localTestPool} from '../api/helpers/testDb';
import {randomToken,tokenHash} from '../../functions/_shared/session';
const pool=localTestPool();let school:string,actor:string,other:string,session:string,topic:string;
const payload={formId:'form_synthetic_12345',sourceTitle:'Nguồn thử',revision:'r1',rawTotal:20,questions:[{legacyId:'a',qtype:'mc',body:'Câu thử',description:'',required:true,options:[{text:'A',image:null},{text:'B',image:null}],rows:null,answer:[1],points:20,image:null}]};
const context=async(id=topic,hash=session)=>(await pool.query('select public.teacher_forms_context($1,$2) v',[hash,id])).rows[0].v;
const commit=async(id:string,etag:string,data=payload,hash=session)=>(await pool.query('select public.teacher_forms_commit($1,$2,$3,$4,$5,$6::jsonb) v',[hash,id,'signed-'+id,topic,etag,JSON.stringify(data)])).rows[0].v;
beforeAll(async()=>{school=(await pool.query("insert into public.schools(name) values('Synthetic Forms import') returning id")).rows[0].id;
 for(const n of [0,1]){const uid=(await pool.query("insert into public.users(school_id,username,password_hash,display_name,role,must_change_password) values($1,$2,'unused','Synthetic','teacher',false) returning id",[school,'forms-'+crypto.randomUUID()])).rows[0].id;if(n)other=uid;else actor=uid;}
 const token=randomToken();session=await tokenHash(token);await pool.query("insert into public.app_sessions(token_hash,kind,user_id,expires_at) values($1,'teacher',$2,now()+interval '1 hour')",[session,actor]);
 topic='shared-'+crypto.randomUUID();await pool.query("insert into public.topics(id,khoi,chude,test,kind,legacy_form_id) values($1,4,'Nguồn','Bộ thử','shared',$2)",[topic,payload.formId]);
});
afterAll(async()=>{if(school){await pool.query('delete from public.legacy_records where school_id=$1',[school]);await pool.query('delete from public.topics where id=$1 or owner_id in($2,$3)',[topic,actor,other]);await pool.query('delete from public.app_sessions where user_id in($1,$2)',[actor,other]);await pool.query('delete from public.resource_revisions where school_id=$1',[school]);await pool.query('delete from public.users where school_id=$1',[school]);await pool.query('delete from public.schools where id=$1',[school]);}await pool.end();});
it('copies shared Forms into a private topic, preserves metadata and commits exactly once',async()=>{
 const ctx=await context(),id=crypto.randomUUID(),result=await commit(id,ctx.etag);expect(result.copied).toBe(true);expect(result.questions).toBe(1);
 expect((await pool.query('select count(*)::int n from public.questions where topic_id=$1',[topic])).rows[0].n).toBe(0);
 const saved=(await pool.query('select * from public.topics where id=$1',[result.topicId])).rows[0];expect(saved.owner_id).toBe(actor);expect(saved.ready).toBe(false);expect(saved.test).toBe('Bộ thử');
 expect(await commit(id,ctx.etag)).toEqual(result);expect((await pool.query('select count(*)::int n from public.questions where topic_id=$1',[result.topicId])).rows[0].n).toBe(1);
});
it('rejects stale previews, foreign private topics, changed source links and revoked sessions',async()=>{
 const ctx=await context();await pool.query('update public.topics set test=$1 where id=$2',['Đã sửa',ctx.targetId]);await expect(commit(crypto.randomUUID(),ctx.etag)).rejects.toMatchObject({message:'CONFLICT'});
 const fresh=await context();await expect(commit(crypto.randomUUID(),fresh.etag,{...payload,formId:'different_source'})).rejects.toMatchObject({message:'CONFLICT'});
 const foreign='private-'+crypto.randomUUID();await pool.query("insert into public.topics(id,khoi,chude,test,kind,owner_id,legacy_form_id) values($1,4,'Nguồn','Riêng','teacher',$2,$3)",[foreign,other,payload.formId]);await expect(context(foreign)).rejects.toMatchObject({message:'FORBIDDEN'});
 await pool.query('update public.app_sessions set revoked_at=now() where token_hash=$1',[session]);await expect(commit(crypto.randomUUID(),fresh.etag)).rejects.toMatchObject({message:'UNAUTHENTICATED'});
});
it('serializes shared-source and private-source imports without inverse-lock deadlocks',async()=>{
 await pool.query('update public.app_sessions set revoked_at=null where token_hash=$1',[session]);
 const sharedCtx=await context(),privateCtx=await context(sharedCtx.targetId),blocker=await pool.connect(),privateClient=await pool.connect(),sharedClient=await pool.connect();
 const privatePid=(await privateClient.query('select pg_backend_pid() pid')).rows[0].pid,sharedPid=(await sharedClient.query('select pg_backend_pid() pid')).rows[0].pid;
 const waitBlocked=async(pid:number)=>{for(let i=0;i<100;i++){if((await pool.query('select cardinality(pg_blocking_pids($1))>0 blocked',[pid])).rows[0].blocked)return;await new Promise(r=>setTimeout(r,10));}throw Error('Concurrent query did not reach its lock');};
 try{await blocker.query('begin');await blocker.query('select id from public.topics where id=$1 for update',[sharedCtx.targetId]);
  const run=(client:typeof privateClient,source:string,etag:string)=>client.query('select public.teacher_forms_commit($1,$2,$3,$4,$5,$6::jsonb) v',[session,crypto.randomUUID(),'test',source,etag,JSON.stringify(payload)]).then(()=>({error:null}),e=>({error:e.code,message:e.message}));
  const first=run(privateClient,sharedCtx.targetId,privateCtx.etag);await waitBlocked(privatePid);const second=run(sharedClient,topic,sharedCtx.etag);await waitBlocked(sharedPid);await blocker.query('commit');const outcomes=await Promise.all([first,second]);expect(outcomes.some(r=>r.error==='40P01')).toBe(false);expect(outcomes.some(r=>r.error===null)).toBe(true);
 }finally{await blocker.query('rollback');blocker.release();privateClient.release();sharedClient.release();}
});
