import {afterAll,beforeAll,expect,it} from 'vitest';
import {localTestPool} from '../api/helpers/testDb';
import {firstTeacherSql} from '../../../tools/scripts/firstTeacherSql';
const pool=localTestPool(),schema='bootstrap_test_'+crypto.randomUUID().replaceAll('-','');
const data={school:"Trường 'An Bình'; --",username:'teacher-test',displayName:'Giáo viên đầu tiên',passwordHash:'test-hash-not-a-real-password'};
beforeAll(async()=>{
 await pool.query(`create schema ${schema}`);
 await pool.query(`create table ${schema}.schools(like public.schools including all)`);
 await pool.query(`create table ${schema}.users(like public.users including all)`);
});
afterAll(async()=>{await pool.query(`drop schema ${schema} cascade`);await pool.end();});
it('creates the first teacher atomically with original text and mandatory password change',async()=>{
 await pool.query(firstTeacherSql(data,schema));
 const result=await pool.query(`select u.username,u.display_name,u.role,u.must_change_password,s.name from ${schema}.users u join ${schema}.schools s on s.id=u.school_id`);
 expect(result.rows).toEqual([{username:data.username,display_name:data.displayName,role:'teacher',must_change_password:true,name:data.school}]);
});
it('refuses a second bootstrap and never resets an existing credential',async()=>{
 await expect(pool.query(firstTeacherSql({...data,passwordHash:'changed'},schema))).rejects.toThrow('INITIAL_TEACHER_ALREADY_EXISTS');
 expect((await pool.query(`select password_hash from ${schema}.users`)).rows).toEqual([{password_hash:data.passwordHash}]);
 expect((await pool.query(`select count(*)::int as n from ${schema}.schools`)).rows[0].n).toBe(1);
});
it('rejects invalid metadata and schema identifiers before emitting SQL',()=>{
 expect(()=>firstTeacherSql(data,'public; select 1')).toThrow('Invalid schema');
 expect(()=>firstTeacherSql({...data,school:''})).toThrow('Invalid first teacher');
});
