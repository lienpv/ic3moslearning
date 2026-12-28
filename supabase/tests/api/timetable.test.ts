import {expect,it} from 'vitest';
import {createApi} from '../../functions/api/app';
import {createRpcDb} from '../../functions/_shared/db';

const origin='https://school.example';
const version=(from:string)=>({name:'Thời khóa biểu',from,cells:{'1':Array(8).fill(''),'2':Array(8).fill(''),'3':Array(8).fill(''),'4':Array(8).fill(''),'5':Array(8).fill('')}});
function setup(){
 const calls:{name:string;args:Record<string,unknown>}[]=[];
 const app=createApi({db:{async rpc<T>(name:string,args:Record<string,unknown>):Promise<T>{calls.push({name,args});if(name==='teacher_timetable_get')return{versions:[]} as T;if(name==='teacher_period_times_get')return{times:Array(8).fill('')} as T;return undefined as T;}},config:{appOrigin:origin,supabaseUrl:'https://db.example',serviceRoleKey:'service-key',secretPepper:'x'.repeat(40)}});
 return {app,calls};
}
const post=(app:ReturnType<typeof createApi>,path:string,body:unknown)=>app.request(origin+path,{method:'PUT',headers:{Origin:origin,Cookie:'ic3_session='+'b'.repeat(64),'Content-Type':'application/json'},body:JSON.stringify(body)});

it('saves valid versioned timetable data without truncating class labels',async()=>{
 const {app,calls}=setup(),data=version('2026-10-12');data.cells['1'][0]='4.G3469';
 const response=await post(app,'/api/teacher/timetable',{versions:[data]});
 expect(response.status).toBe(204);expect(calls[0].args.p_versions).toEqual([data]);
});
it('rejects duplicate dates, incomplete weekdays and non-eight period-time arrays',async()=>{
 const {app,calls}=setup();
 expect((await post(app,'/api/teacher/timetable',{versions:[version('2026-10-12'),version('2026-10-12')]})).status).toBe(400);
 const incomplete=version('2026-10-13');delete (incomplete.cells as Record<string,string[]>)['5'];
 expect((await post(app,'/api/teacher/timetable',{versions:[incomplete]})).status).toBe(400);
 expect((await post(app,'/api/teacher/period-times',{times:Array(7).fill('07h30-08h05')})).status).toBe(400);
 expect(calls).toHaveLength(0);
});
it('returns eight empty default times and rejects calls without a session',async()=>{
 const {app,calls}=setup();
 const response=await app.request(origin+'/api/teacher/period-times',{headers:{Cookie:'ic3_session='+'c'.repeat(64)}});
 expect(response.status).toBe(200);expect(await response.json()).toEqual({times:Array(8).fill('')});
 expect((await app.request(origin+'/api/teacher/timetable')).status).toBe(401);
 expect(calls).toHaveLength(1);
});

it('rejects invalid clock ranges that cannot be used for automatic class selection',async()=>{
 const {app,calls}=setup();for(const value of ['08:00','24h00-25h00','08h70-09h00','09h00-08h00'])expect((await post(app,'/api/teacher/period-times',{times:[value,...Array(7).fill('')]})).status).toBe(400);
 expect(calls).toHaveLength(0);
});

it('handles 204 No Content and empty 200 responses from void PostgREST RPCs without throwing 500',async()=>{
 const db204=createRpcDb('https://db.example','service-key',async()=>new Response(null,{status:204}));
 await expect(db204.rpc('teacher_timetable_save',{})).resolves.toBeUndefined();
 const dbEmpty=createRpcDb('https://db.example','service-key',async()=>new Response('',{status:200}));
 await expect(dbEmpty.rpc('teacher_period_times_save',{})).resolves.toBeUndefined();

 const app=createApi({db:db204,config:{appOrigin:origin,supabaseUrl:'https://db.example',serviceRoleKey:'service-key',secretPepper:'x'.repeat(40)}});
 expect((await post(app,'/api/teacher/timetable',{versions:[version('2026-10-12')]})).status).toBe(204);
 expect((await post(app,'/api/teacher/period-times',{times:Array(8).fill('07h30-08h05')})).status).toBe(204);
});
