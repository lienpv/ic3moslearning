import { Pool } from 'pg';
export function assertLocalDatabase(connectionString: string) {
  const url=new URL(connectionString);
  if(!['postgres:','postgresql:'].includes(url.protocol)||!['127.0.0.1','localhost','[::1]'].includes(url.hostname)||url.port!=='65422'||url.pathname!=='/postgres'||url.search||url.hash){
    throw Error('Tests and reset are restricted to the IC3 local database on port 65422');
  }
}
export function assertIsolatedTestDatabase(connectionString:string){const url=new URL(connectionString);if(!['postgres:','postgresql:'].includes(url.protocol)||!['127.0.0.1','localhost','[::1]'].includes(url.hostname)||url.port!=='65425'||url.pathname!=='/postgres'||url.search||url.hash)throw Error('Integration tests require the dedicated loopback database on port65425');}
export function localTestPool(){
  try{process.loadEnvFile('.env.local');}catch{}
  const isolated=process.env.IC3_TEST_DATABASE_URL;if(isolated){assertIsolatedTestDatabase(isolated);return new Pool({connectionString:isolated,max:4,connectionTimeoutMillis:3000});}
  const connectionString=process.env.DATABASE_URL||'';
  assertLocalDatabase(connectionString);
  return new Pool({connectionString,max:4,connectionTimeoutMillis:3000});
}
