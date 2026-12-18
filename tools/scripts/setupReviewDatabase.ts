import fs from 'node:fs/promises';
import {Pool} from 'pg';
import {assertIsolatedTestDatabase} from '../../supabase/tests/api/helpers/testDb';
const connectionString=process.env.IC3_TEST_DATABASE_URL||'';assertIsolatedTestDatabase(connectionString);
const pool=new Pool({connectionString});try{
 const count=(await pool.query("select count(*)::int n from pg_tables where schemaname='public'")).rows[0].n;if(count!==0)throw Error('Only an empty dedicated integration database may be initialized. No reset performed.');
 await pool.query("do $$begin if not exists(select from pg_roles where rolname='anon')then create role anon nologin;end if;if not exists(select from pg_roles where rolname='authenticated')then create role authenticated nologin;end if;if not exists(select from pg_roles where rolname='service_role')then create role service_role nologin bypassrls;end if;end$$;create schema if not exists storage;create table if not exists storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[])");
 for(const name of (await fs.readdir('supabase/migrations')).filter(name=>name.endsWith('.sql')).sort()){
  await pool.query('begin');try{await pool.query(await fs.readFile('supabase/migrations/'+name,'utf8'));await pool.query('commit');console.log('Applied local integration schema: '+name);}catch(error){await pool.query('rollback');throw error;}
 }
}finally{await pool.end();}