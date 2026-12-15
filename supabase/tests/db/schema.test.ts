import { beforeAll, afterAll, it, expect } from 'vitest';
import { localTestPool,assertLocalDatabase } from '../api/helpers/testDb';
const pool=localTestPool();
beforeAll(async()=>{await pool.query('select 1');});afterAll(()=>pool.end());
it('contains the core tables, RLS and service-only health RPC',async()=>{
 const names=['schools','users','classes','students','topics','questions','submissions','app_sessions','login_attempts','resource_revisions','legacy_records'];
 const result=await pool.query('select relname, relrowsecurity from pg_class join pg_namespace n on n.oid=relnamespace where n.nspname=$1 and relname=any($2)', ['public',names]);
 expect(result.rows).toHaveLength(names.length);expect(result.rows.every(r=>r.relrowsecurity)).toBe(true);
 const health=await pool.query('select public.health() as health');expect(health.rows[0].health).toEqual({ok:true});
 const permissions=await pool.query("select has_function_privilege('anon','public.health()','EXECUTE') as anon,has_table_privilege('authenticated','public.users','SELECT') as user_read");
 expect(permissions.rows[0]).toEqual({anon:false,user_read:false});
});
it('rejects invalid class grade and duplicate teacher names in real PostgreSQL',async()=>{
 const c=await pool.connect();try{
 await c.query('begin');
 const {rows:[school]}=await c.query("insert into public.schools(name) values ('Synthetic schema test') returning id");
 const {rows:[user]}=await c.query("insert into public.users(school_id,username,password_hash,display_name,role) values ($1,$2,'test-hash','Synthetic','teacher') returning id",[school.id,crypto.randomUUID()]);
 await c.query('savepoint check_grade');
 await expect(c.query("insert into public.classes(school_id,teacher_id,khoi,name) values ($1,$2,6,'6.1')",[school.id,user.id])).rejects.toMatchObject({code:'23514'});
 await c.query('rollback to savepoint check_grade');
 const {rows:[existing]}=await c.query('select username from public.users where id=$1',[user.id]);
 await expect(c.query("insert into public.users(school_id,username,password_hash,display_name,role) values ($1,$2,'x','x','teacher')",[school.id,existing.username])).rejects.toMatchObject({code:'23505'});
 }finally{await c.query('rollback');c.release();}
});
it('blocks remote reset/test targets before connecting',()=>{
 expect(()=>assertLocalDatabase('postgresql://user:pass@db.example.com:5432/postgres')).toThrow();
 expect(()=>assertLocalDatabase('postgresql://user:pass@127.0.0.1:5432/another')).toThrow();
 expect(()=>assertLocalDatabase('postgresql://user:pass@127.0.0.1:65422/postgres?host=db.remote.example&port=5432')).toThrow();
 expect(()=>assertLocalDatabase('postgresql://user:pass@127.0.0.1:65422/postgres#override')).toThrow();
});
