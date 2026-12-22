import { beforeAll,afterAll,it,expect } from 'vitest';
import { localTestPool } from '../api/helpers/testDb';
import { createApi } from '../../functions/api/app';
import type { ApiDb } from '../../functions/_shared/db';
import { hashSecret } from '../../functions/_shared/password';
const pool=localTestPool();
const config={supabaseUrl:'http://127.0.0.1:65421',serviceRoleKey:'not-used-by-sql-test',appOrigin:'http://localhost:5173',secretPepper:process.env.SECRET_PEPPER!};
const db:ApiDb={async rpc<T>(name:string,args:Record<string,unknown>):Promise<T>{
 if(!/^[a-z_]+$/.test(name)||Object.keys(args).some(k=>!/^p_[a-z_]+$/.test(k)))throw Error('Unsafe RPC identifier');
 const keys=Object.keys(args),result=await pool.query(`select public.${name}(${keys.map((k,i)=>`${k}=>$${i+1}`).join(',')}) as value`,keys.map(k=>args[k]));return result.rows[0].value as T;
}};
const app=createApi({db,config});
const username='test-'+crypto.randomUUID();let schoolId:string;
const send=(path:string,body:unknown,cookie?:string)=>app.request(path,{method:'POST',headers:{Origin:config.appOrigin,'Content-Type':'application/json',...(cookie?{Cookie:cookie}:{})},body:JSON.stringify(body)});
beforeAll(async()=>{
 const {rows:[school]}=await pool.query("insert into public.schools(name) values ('Synthetic auth test') returning id");schoolId=school.id;
 await pool.query("insert into public.users(school_id,username,password_hash,display_name,role) values ($1,$2,$3,'Giáo viên thử','teacher')",[schoolId,username,await hashSecret('temporary123',config.secretPepper)]);
});
afterAll(async()=>{await pool.query('delete from public.app_sessions where user_id in(select id from public.users where school_id=$1)',[schoolId]);await pool.query('delete from public.users where school_id=$1',[schoolId]);await pool.query('delete from public.schools where id=$1',[schoolId]);await pool.end();});
it('authenticates the teacher with an opaque cookie and requires a real password change',async()=>{
 expect((await send('/api/auth/login',{username,password:'wrong'})).status).toBe(401);
 const response=await send('/api/auth/login',{username,password:'temporary123'});expect(response.status).toBe(200);
 expect(await response.json()).toEqual({displayName:'Giáo viên thử',mustChangePassword:true});
 const cookie=response.headers.get('set-cookie')!;expect(cookie).toContain('HttpOnly');expect(cookie).toContain('SameSite=Lax');expect(cookie).not.toContain('temporary123');
 const token=cookie.match(/ic3_teacher_session=([^;]+)/)![1];expect(token).toMatch(/^[a-f0-9]{64}$/);
 const {rows:[session]}=await pool.query('select token_hash from public.app_sessions where user_id=(select id from public.users where username=$1)',[username]);expect(session.token_hash).not.toBe(token);
 const me=await app.request('/api/auth/me',{headers:{Cookie:cookie}});expect(me.status).toBe(200);expect((await me.json()).mustChangePassword).toBe(true);
 expect((await app.request('/api/teacher/overview',{headers:{Cookie:cookie}})).status).toBe(403);
 expect((await send('/api/auth/change-password',{oldPassword:'temporary123',newPassword:'123'},cookie)).status).toBe(400);
 expect((await send('/api/auth/change-password',{oldPassword:'wrong',newPassword:'new-password-123'},cookie)).status).toBe(401);
 expect((await send('/api/auth/change-password',{oldPassword:'temporary123',newPassword:'new-password-123'},cookie)).status).toBe(204);
 const again=await send('/api/auth/login',{username,password:'new-password-123'});expect(again.status).toBe(200);expect((await again.json()).mustChangePassword).toBe(false);
 expect((await send('/api/auth/logout',{},cookie)).status).toBe(204);
 expect((await app.request('/api/auth/me',{headers:{Cookie:cookie}})).status).toBe(401);
});
it('does not issue a session for a password replaced during an in-flight login',async()=>{
 const nextHash=await hashSecret('latest-password',config.secretPepper);
 const raceDb:ApiDb={async rpc<T>(name:string,args:Record<string,unknown>):Promise<T>{
  if(name==='auth_create_session'){
   await pool.query('update public.users set password_hash=$1 where username=$2',[nextHash,username]);
   await pool.query('update public.app_sessions set revoked_at=now() where user_id=(select id from public.users where username=$1)',[username]);
  }
  return db.rpc<T>(name,args);
 }};
 const response=await createApi({db:raceDb,config}).request('/api/auth/login',{method:'POST',headers:{Origin:config.appOrigin,'Content-Type':'application/json'},body:JSON.stringify({username,password:'new-password-123'})});
 expect(response.status).toBe(401);
});
