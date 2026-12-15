import {it,expect} from 'vitest';
import {seedTeacher} from '../../../tools/scripts/seedTeacher';
import {localTestPool} from '../api/helpers/testDb';
it('does not duplicate or reset the password of an existing teacher',async()=>{
 const pool=localTestPool();const opts={school:'Synthetic seed '+crypto.randomUUID(),username:'seed-'+crypto.randomUUID(),password:'first-password',displayName:'Synthetic Teacher',pepper:process.env.SECRET_PEPPER!};
 let id:string|undefined;try{
  id=await seedTeacher(pool,opts);const before=(await pool.query('select password_hash from public.users where id=$1',[id])).rows[0].password_hash;
  expect(await seedTeacher(pool,{...opts,password:'a-different-password'})).toBe(id);
  const after=await pool.query('select password_hash from public.users where username=$1',[opts.username]);expect(after.rowCount).toBe(1);expect(after.rows[0].password_hash).toBe(before);
 }finally{if(id)await pool.query('delete from public.users where id=$1',[id]);await pool.query('delete from public.schools where name=$1',[opts.school]);await pool.end();}
});
