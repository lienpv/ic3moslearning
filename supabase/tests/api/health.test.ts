import { describe, it, expect } from 'vitest';
import { createApi } from '../../functions/api/app.ts';
import type { ApiDb } from '../../functions/_shared/db.ts';
const config={supabaseUrl:'http://127.0.0.1:54321',serviceRoleKey:'server-only-test',appOrigin:'http://localhost:5173',secretPepper:'test-only'};
describe('health and API boundary',()=>{
  it('returns 200 only after a successful database RPC',async()=>{
    const calls:string[]=[];
    const db:ApiDb={rpc:async<T>(name:string)=>{calls.push(name);return {ok:true} as T;}};
    const response=await createApi({db,config}).request('/api/health');
    expect(response.status).toBe(200);expect(await response.json()).toEqual({ok:true,db:true});expect(calls).toEqual(['health']);
  });
  it('returns 503 on database failure without leaking internal errors',async()=>{
    const db:ApiDb={rpc:async()=>{throw Error('secret connection string');}};
    const response=await createApi({db,config}).request('/api/health');
    expect(response.status).toBe(503);expect(await response.text()).not.toContain('secret connection');
  });
  it('rejects cross-origin writes before dispatching a private route',async()=>{
    const db:ApiDb={rpc:async()=>{throw Error('must not call');}};
    const response=await createApi({db,config}).request('/api/auth/logout',{method:'POST',headers:{Origin:'https://foreign.example'}});
    expect(response.status).toBe(403);
  });
});
