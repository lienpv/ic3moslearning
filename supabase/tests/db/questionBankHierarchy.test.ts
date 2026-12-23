import fs from 'node:fs/promises';
import {beforeAll,afterAll,it,expect} from 'vitest';
import {createQuestionBankFixture} from '../api/helpers/questionBankFixture';
let f:Awaited<ReturnType<typeof createQuestionBankFixture>>;
beforeAll(async()=>{f=await createQuestionBankFixture();});afterAll(async()=>{if(f)await f.cleanup();});
it('backfill_preserves_ids_and_owner_grade_boundaries',async()=>{
 const rows=(await f.pool.query('select t.id,t.owner_id,t.khoi,t.bank_subject_id,s.program_id,p.owner_id program_owner,p.grade,count(q.id)::int questions,sum(q.points)::int points from public.topics t join public.bank_subjects s on s.id=t.bank_subject_id join public.bank_programs p on p.id=s.program_id left join public.questions q on q.topic_id=t.id where t.id=any($1) group by t.id,s.program_id,p.owner_id,p.grade',[Object.values(f.tests)])).rows;
 expect(rows).toHaveLength(4);for(const row of rows){expect(row.id).toBeTruthy();expect(row.owner_id).toBe(row.program_owner);expect(row.khoi).toBe(row.grade);expect(row.questions).toBe(1);expect(row.points).toBe(10);}expect(new Set(rows.map(row=>row.program_id)).size).toBe(3);
});
it('same_names_are_scoped_by_owner_and_grade',async()=>{
 const bank=await f.rpcAs('admin','teacher_question_bank_get');const one=bank.tests.find((t:any)=>t.id===f.tests.privateTest),two=bank.tests.find((t:any)=>t.id===f.tests.otherPrivateTest);
 expect(one.subject).toBe(two.subject);expect(one.subjectId).not.toBe(two.subjectId);expect(one.programId).not.toBe(two.programId);expect(one.canEdit).toBe(true);
});
it('school_scope_hides_other_school_and_private_siblings',async()=>{
 await f.pool.query("update public.topics set bank_scope='school',bank_scope_school_id=$2 where id=$1",[f.tests.schoolTest,f.schools[0]]);
 const same=await f.rpcAs('teacherB','teacher_question_bank_get'),other=await f.rpcAs('teacherOtherSchool','teacher_question_bank_get');
 expect(same.tests.map((t:any)=>t.id)).toContain(f.tests.schoolTest);expect(same.tests.map((t:any)=>t.id)).not.toContain(f.tests.privateTest);expect(other.tests.map((t:any)=>t.id)).not.toContain(f.tests.schoolTest);expect(other.tests.map((t:any)=>t.id)).toContain(f.tests.sharedTest);
 const school=same.tests.find((t:any)=>t.id===f.tests.schoolTest);expect(school.effectiveScope).toBe('school');expect(school.effectiveSchoolId).toBe(f.schools[0]);expect(school.canEdit).toBe(false);expect(same.schools).toBeUndefined();
});
it('selected_school_can_differ_from_owner_and_admin_school',async()=>{
 await f.pool.query('update public.topics set bank_scope_school_id=$2 where id=$1',[f.tests.schoolTest,f.schools[1]]);
 const same=await f.rpcAs('teacherB','teacher_question_bank_get'),other=await f.rpcAs('teacherOtherSchool','teacher_question_bank_get');expect(same.tests.map((t:any)=>t.id)).not.toContain(f.tests.schoolTest);expect(other.tests.map((t:any)=>t.id)).toContain(f.tests.schoolTest);
});

it('backfill_preserves_existing_questions_and_submission_references_in_a_legacy_schema',async()=>{
 const schema='bank_migration_'+crypto.randomUUID().replaceAll('-',''),client=await f.pool.connect();
 try{await client.query('begin');await client.query('create schema '+schema);
 await client.query(`create table ${schema}.schools(id uuid primary key,name text);create table ${schema}.users(id uuid primary key,school_id uuid,role text);create table ${schema}.topics(id text primary key,khoi smallint,chude text,test text,kind text,owner_id uuid,raw_total numeric,ready boolean,content_version bigint,external_id text,legacy_form_id text);create table ${schema}.questions(id uuid primary key,topic_id text,points numeric);create table ${schema}.submissions(id uuid primary key,topic_id text,score numeric)`);
 await client.query(`insert into ${schema}.users(id,role)values($1,'teacher')`,[f.actors.teacherA.id]);
 await client.query(`insert into ${schema}.topics(id,khoi,chude,test,kind,owner_id,raw_total,ready,content_version)values('legacy-shared',4,'Same title','Test','shared',null,10,true,1),('legacy-private',4,'Same title','Test','teacher',$1,10,true,1)`,[f.actors.teacherA.id]);
 await client.query(`insert into ${schema}.questions values(gen_random_uuid(),'legacy-shared',10),(gen_random_uuid(),'legacy-private',10);insert into ${schema}.submissions values(gen_random_uuid(),'legacy-shared',900)`);
 const snapshot=`select (select jsonb_agg(q order by id)from ${schema}.questions q)questions,(select jsonb_agg(s order by id)from ${schema}.submissions s)submissions`;
 const before=(await client.query(snapshot)).rows[0];
 let migration=await fs.readFile('supabase/migrations/20261215000690_question_bank_hierarchy.sql','utf8');migration=migration.replace(/^begin;/m,'').replace(/^commit;/m,'').replaceAll('public.',schema+'.').replaceAll("n.nspname='public'","n.nspname='"+schema+"'");await client.query(migration);
 expect((await client.query(snapshot)).rows[0]).toEqual(before);
 const parents=(await client.query(`select t.id,p.owner_id,p.scope from ${schema}.topics t join ${schema}.bank_subjects s on s.id=t.bank_subject_id join ${schema}.bank_programs p on p.id=s.program_id order by t.id`)).rows;expect(parents).toEqual([{id:'legacy-private',owner_id:f.actors.teacherA.id,scope:'private'},{id:'legacy-shared',owner_id:null,scope:'system'}]);
 }finally{await client.query('rollback');client.release();}
});
