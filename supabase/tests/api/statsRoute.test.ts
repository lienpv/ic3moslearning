import {it,expect} from 'vitest';
import {createApi} from '../../functions/api/app';

it('validates stats month and headcount note scope',async()=>{
 const app=createApi({db:{async rpc(){throw Error('UNAUTHENTICATED');}},config:{appOrigin:'http://localhost:5173',supabaseUrl:'http://localhost',serviceRoleKey:'unused',secretPepper:'x'.repeat(40)}});
 const headers={Origin:'http://localhost:5173',Cookie:'ic3_session='+'1'.repeat(64)};
 expect((await app.request('/api/teacher/stats/teaching/source?month=bad',{headers})).status).toBe(400);
 expect((await app.request('/api/teacher/stats/headcount/source?month=2026-10',{headers})).status).toBe(401);
 expect((await app.request('/api/teacher/stats/headcount-note',{method:'PUT',headers:{...headers,'Content-Type':'application/json'},body:JSON.stringify({classId:'bad',month:'2026-10',note:'Ghi chú'})})).status).toBe(400);
});
