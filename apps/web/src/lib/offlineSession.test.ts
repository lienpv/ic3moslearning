import {it,expect,vi} from 'vitest';
import {rememberStudent,readStudent,forgetStudent,createStudentTransport} from './offlineSession';
import {ApiError} from './api';
const actor={kind:'student' as const,id:'A',schoolId:'school',displayName:'Học sinh thử'};
function storage(){const data=new Map<string,string>();return {getItem:(k:string)=>data.get(k)??null,setItem:(k:string,v:string)=>{data.set(k,v);},removeItem:(k:string)=>{data.delete(k);}};}
it('remembers only public student metadata and clears the same-tab hint for teachers/logout',()=>{
 const store=storage();rememberStudent({...actor,pin:'1234',token:'secret'} as any,store);expect(readStudent(store)).toEqual(actor);expect(store.getItem('ic3-offline-student')).not.toMatch(/pin|token|secret/);rememberStudent({...actor,kind:'teacher'},store);expect(readStudent(store)).toBeNull();rememberStudent(actor,store);forgetStudent(store);expect(readStudent(store)).toBeNull();
});
it('blocks submission under a different cookie owner and coalesces reconnect verification',async()=>{
 let current={...actor,id:'B'},offline=false;const requests:string[]=[];
 const gate=createStudentTransport('school/A',async(path)=>{requests.push(path);if(offline)throw new ApiError(0,'offline');if(path==='/api/auth/me')return current;return {ok:true};});
 await expect(gate.send('/api/student/attempts','POST',{})).rejects.toMatchObject({status:401});expect(requests).toEqual(['/api/auth/me']);
 current=actor;requests.length=0;await Promise.all([gate.send('/api/student/topics','GET',{}),gate.send('/api/student/drafts/t1','PUT',{})]);expect(requests.filter(p=>p==='/api/auth/me')).toHaveLength(1);
 offline=true;await expect(gate.send('/api/student/topics','GET',{})).rejects.toMatchObject({status:0});current={...actor,id:'B'};offline=false;await expect(gate.send('/api/student/attempts','POST',{})).rejects.toMatchObject({status:401});expect(requests.filter(p=>p==='/api/student/attempts')).toHaveLength(0);
});
it('keeps the login machine on same-owner session refresh and offline restore',()=>{
 const store=storage();
 rememberStudent({...actor,machine:'12'},store);
 rememberStudent(actor,store);
 expect(readStudent(store)?.machine).toBe('12');
 rememberStudent({...actor,machine:'0'},store);
 expect(readStudent(store)?.machine).toBe('0');
 rememberStudent({...actor,id:'B'},store);
 expect(readStudent(store)?.machine).toBeUndefined();
});
