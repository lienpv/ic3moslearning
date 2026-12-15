import { Pool } from 'pg';
import { hashSecret } from '../../supabase/functions/_shared/password.ts';
import { assertLocalDatabase } from '../../supabase/tests/api/helpers/testDb.ts';
import { pathToFileURL } from 'node:url';
export async function seedTeacher(pool:Pool,opts:{school:string;username:string;password:string;displayName:string;pepper:string}):Promise<string>{
 const c=await pool.connect();try{
  await c.query('begin');await c.query('select pg_advisory_xact_lock(hashtext($1))',['seed-school:'+opts.school]);
  const existing=await c.query('select id from public.users where username=$1',[opts.username]);
  if(existing.rows.length){await c.query('commit');return existing.rows[0].id;}
  let school=(await c.query('select id from public.schools where name=$1 order by id limit 1',[opts.school])).rows[0];
  if(!school)school=(await c.query('insert into public.schools(name) values($1) returning id',[opts.school])).rows[0];
  const hash=await hashSecret(opts.password,opts.pepper);
  const user=(await c.query("insert into public.users(school_id,username,password_hash,display_name,role) values($1,$2,$3,$4,'teacher') returning id",[school.id,opts.username,hash,opts.displayName])).rows[0];
  await c.query('commit');return user.id;
 }catch(e){await c.query('rollback');throw e;}finally{c.release();}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 try{process.loadEnvFile('.env.local');}catch{}
 const connectionString=process.env.DATABASE_URL||'';assertLocalDatabase(connectionString);
 const [username,password,displayName,school]=process.argv.slice(2);
 if(!username||!password||!displayName||!school)throw Error('Usage: npm run seed:teacher -- username temporaryPassword displayName school');
 const pool=new Pool({connectionString});try{await seedTeacher(pool,{username,password,displayName,school,pepper:process.env.SECRET_PEPPER||''});console.log('Đã chuẩn bị giáo viên local; không đặt lại mật khẩu tài khoản đã có.');}finally{await pool.end();}
}
