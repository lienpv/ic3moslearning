import {it,expect} from 'vitest';
import {createApi} from '../../functions/api/app';

it('validates result and dashboard queries before database access',async()=>{
 const app=createApi({db:{async rpc(){throw Error('Unexpected database access');}},config:{appOrigin:'http://localhost:5173',supabaseUrl:'http://localhost',serviceRoleKey:'unused',secretPepper:'x'.repeat(40)}});
 const headers={Origin:'http://localhost:5173',Cookie:'ic3_session='+'1'.repeat(64)};
 expect((await app.request('/api/teacher/results?day=bad&classId=x',{headers})).status).toBe(400);
 expect((await app.request('/api/teacher/reports?day=2026-12-17&classId=x',{headers})).status).toBe(400);
 expect((await app.request('/api/teacher/results/count?day=2026-12-17&classId=x',{headers})).status).toBe(400);
 expect((await app.request('/api/teacher/dashboard/source?day=bad&days=7',{headers})).status).toBe(400);
});
