import type {UserSession} from '../components/LoginPanel';
import {ApiError} from './api';
import {clearAiExplanationCache} from './aiCache';
type HintStore=Pick<Storage,'getItem'|'setItem'|'removeItem'>;
const key='ic3-offline-student';
export function forgetStudent(store?:HintStore){if(!store)clearAiExplanationCache();try{(store??sessionStorage).removeItem(key);}catch{}}
export function rememberStudent(actor:UserSession,store?:HintStore){
 if(actor.kind!=='student'){forgetStudent(store);return;}
 const previous=readStudent(store);
 const machine=actor.machine??(previous?.id===actor.id&&previous.schoolId===actor.schoolId?previous.machine:undefined);
 try{(store??sessionStorage).setItem(key,JSON.stringify({kind:'student',id:actor.id,schoolId:actor.schoolId,displayName:actor.displayName,...(actor.classId?{classId:actor.classId}:{}),...(machine!==undefined?{machine}:{})}));}catch{}
}
export function readStudent(store?:HintStore):UserSession|null{
 try{const actor=JSON.parse((store??sessionStorage).getItem(key)||'null');if(actor?.kind!=='student'||!['id','schoolId','displayName'].every(field=>typeof actor[field]==='string'&&actor[field].length>0))return null;
 return {kind:'student',id:actor.id,schoolId:actor.schoolId,displayName:actor.displayName,...(typeof actor.classId==='string'?{classId:actor.classId}:{}),...(typeof actor.machine==='string'&&/^\d{1,3}$/.test(actor.machine)?{machine:actor.machine}:{})};}catch{return null;}
}
export function createStudentTransport(owner:string,request:(path:string,method:string,data:any,expectedOwner:string)=>Promise<any>){
 let verified=false,checking:Promise<void>|null=null,epoch=0;
 function invalidate(){epoch++;verified=false;}
 async function verify(){
  if(verified)return;
  if(!checking){const generation=epoch;checking=(async()=>{const actor=await request('/api/auth/me','GET',{},owner);if(actor?.kind!=='student'||actor.schoolId+'/'+actor.id!==owner)throw new ApiError(401,'Em cần đăng nhập lại đúng tài khoản để gửi bài đã lưu.');if(generation!==epoch)throw new ApiError(0,'Kết nối vừa thay đổi. Em hãy thử lại.');verified=true;})().finally(()=>{checking=null;});}
  await checking;
 }
 return {invalidate,async send(path:string,method:string,data:any){
  // A queued submission always verifies the cookie owner, including changes in other tabs.
  if(path==='/api/student/attempts')verified=false;
  try{await verify();return await request(path,method,data,owner);}catch(error){if(error instanceof ApiError&&[0,401,403].includes(error.status))invalidate();throw error;}
 }};
}