import {beforeAll,afterAll,it,expect} from 'vitest';
import {localTestPool} from '../api/helpers/testDb';
import {parseSourceSheet} from '../../../tools/import/sourceSheet';
import {sourceSheetSql,type SourceImportJob} from '../../../tools/import/sourceSheetSql';
const pool=localTestPool();let school:string,user:string,username:string;
const hash='ic3-pbkdf2$1$600000$'+'00'.repeat(16)+'$'+'00'.repeat(32);
const make=(name='Nguyễn An'):SourceImportJob=>({runId:crypto.randomUUID(),teacherUsername:username,sourceHash:'test-source',source:parseSourceSheet([{sheet:'Topic',data:[['Khối','Chủ đề','Test','Link Form','Mã','Type'],[4,'Thiết bị','Bàn phím','https://docs.google.com/forms/d/FORM_ID_TEST_SOURCE_12345/edit','source-'+user,0]]},{sheet:'Students',data:[['Lớp','Họ và tên'],['4.SOURCE',name]]}],'synthetic-source'),students:[]});
beforeAll(async()=>{school=(await pool.query("insert into public.schools(name) values('Synthetic sheet import') returning id")).rows[0].id;username='source-'+crypto.randomUUID();user=(await pool.query("insert into public.users(school_id,username,password_hash,display_name,role) values($1,$2,'unused','Synthetic','teacher') returning id",[school,username])).rows[0].id;});
afterAll(async()=>{await pool.query('delete from public.resource_revisions where school_id=$1',[school]);await pool.query('delete from public.legacy_records where school_id=$1',[school]);await pool.query('delete from public.classes where school_id=$1',[school]);await pool.query('delete from public.topics where id=$1',['source-'+user]);await pool.query('delete from public.users where id=$1',[user]);await pool.query('delete from public.schools where id=$1',[school]);await pool.end();});
it('imports atomically, locks new classes, preserves shared provenance and never resets existing PINs',async()=>{
 const job=make();job.students=job.source.students.map(s=>({externalId:s.externalId,id:crypto.randomUUID(),pinHash:hash}));await pool.query(sourceSheetSql(job));
 const student=(await pool.query('select s.*,c.locked from public.students s join public.classes c on c.id=s.class_id where c.school_id=$1',[school])).rows[0];expect(student.locked).toBe(true);expect(student.pin_hash).toBe(hash);
 const topic=(await pool.query('select kind,owner_id,ready from public.topics where id=$1',['source-'+user])).rows[0];expect(topic).toEqual({kind:'shared',owner_id:null,ready:false});
 await pool.query('update public.students set pin_hash=$1,note=$2 where id=$3',['MANUALLY_CHANGED','Teacher note',student.id]);await pool.query(sourceSheetSql(job));const second={...job,runId:crypto.randomUUID()};await pool.query(sourceSheetSql(second));
 const after=(await pool.query('select * from public.students where id=$1',[student.id])).rows[0];expect(after.pin_hash).toBe('MANUALLY_CHANGED');expect(after.note).toBe('Teacher note');expect((await pool.query('select count(*)::int n from public.students where class_id=$1',[student.class_id])).rows[0].n).toBe(1);
 const changed={...job,source:{...job.source,topics:job.source.topics.map(t=>({...t,title:'Different request'}))}};await expect(pool.query(sourceSheetSql(changed))).rejects.toMatchObject({message:'SOURCE_RUN_CONFLICT'});
});
it('blocks ambiguous identity and rolls back all changes without evaluating data as SQL',async()=>{
 const renamed=make('Nguyễn Anh');renamed.students=renamed.source.students.map(s=>({externalId:s.externalId,id:crypto.randomUUID(),pinHash:hash}));
 await expect(pool.query(sourceSheetSql(renamed))).rejects.toMatchObject({message:'SOURCE_IDENTITY_CONFLICT'});
 const job=make("O'Brien ; =1+1");job.students=job.source.students.map(s=>({externalId:s.externalId,id:crypto.randomUUID(),pinHash:hash}));
 const cls=(await pool.query('select id from public.classes where school_id=$1',[school])).rows[0].id;await pool.query("insert into public.students(class_id,full_name,name_key) values($1,$2,$3)",[cls,"O'Brien","o'brien"]);
 await expect(pool.query(sourceSheetSql(job))).rejects.toMatchObject({message:'SOURCE_IDENTITY_CONFLICT'});expect((await pool.query('select count(*)::int n from public.legacy_records where source_key=$1',[job.runId])).rows[0].n).toBe(0);
});
