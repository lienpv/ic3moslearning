import {useEffect,useMemo,useRef,useState,type FormEvent} from 'react';
import {ArrowRight,LockKeyhole} from 'lucide-react';
import {Button} from './ui/button';
import {apiFetch} from '../lib/api';
import {sortClasses,sortStudentsByName} from '../../../../packages/shared/src/students';
import SearchSelect from './SearchSelect';
export interface UserSession{role?:'admin'|'manager'|'teacher';permissions?:Record<string,boolean>;kind:'student'|'teacher';id:string;schoolId:string;displayName:string;mustChangePassword?:boolean;classId?:string;machine?:string}
interface ClassOption{id:string;name:string;schoolId?:string;school?:string;schoolCode?:string|null;parentSchoolId?:string|null;parentSchool?:string|null;schoolLabel?:string}
interface SchoolOption{id:string;label:string;group?:string;code?:string|null}
interface StudentOption{id:string;fullName:string}
interface StudentRoster{pinRequired?:boolean;status:'open'|'chua';students:StudentOption[]}
const STUDENT_SCHOOL_KEY='ic3.student.schoolId';
const STUDENT_PC_MACHINE_KEY='ic3.student.pcMachine';
export function parsePcMachine(raw:string|null|undefined):string{
 if(typeof raw!=='string')return '';
 const matches=raw.trim().match(/\d+/g);
 if(!matches?.length)return '';
 const last=matches[matches.length-1];
 const stripped=last.replace(/^0+/,'')||'0';
 return stripped.slice(0,3);
}
function resolveInitialMachine(search:string):string{
 try{
  const params=new URLSearchParams(search);
  for(const [key,value] of params.entries()){
   if(key.toLowerCase()==='pc'){
    const parsed=parsePcMachine(value);
    if(parsed!==''){
     try{localStorage.setItem(STUDENT_PC_MACHINE_KEY,parsed);}catch{}
     return parsed;
    }
    break;
   }
  }
 }catch{}
 try{
  const saved=localStorage.getItem(STUDENT_PC_MACHINE_KEY)||'';
  if(/^\d{1,3}$/.test(saved))return saved;
 }catch{}
 return '';
}
const PUBLIC_CLASSES_CACHE_KEY='ic3.public.classes.v1';
const PUBLIC_CLASSES_MAX_AGE_MS=24*60*60*1000;
const ROSTER_FOCUS_COOLDOWN_MS=3000;
function readCachedClasses():ClassOption[]|null{
 try{
  const raw=localStorage.getItem(PUBLIC_CLASSES_CACHE_KEY);
  if(!raw)return null;
  const parsed=JSON.parse(raw) as {savedAt?:unknown;classes?:unknown};
  if(!parsed||typeof parsed.savedAt!=='number'||Date.now()-parsed.savedAt>PUBLIC_CLASSES_MAX_AGE_MS||!Array.isArray(parsed.classes))return null;
  const valid=parsed.classes.filter((item):item is ClassOption=>!!item&&typeof item==='object'&&typeof (item as ClassOption).id==='string'&&typeof (item as ClassOption).name==='string');
  return valid.length?valid:null;
 }catch{return null;}
}
function writeCachedClasses(list:ClassOption[]):void{
 try{localStorage.setItem(PUBLIC_CLASSES_CACHE_KEY,JSON.stringify({savedAt:Date.now(),classes:list}));}catch{}
}
function resolveInitialSchool(list:ClassOption[],urlSchoolParam:string):string{
 const schoolList=Array.from(new Map(list.filter(c=>c.schoolId).map(c=>[c.schoolId!,{id:c.schoolId!,code:c.schoolCode||null}])).values());
 if(!schoolList.length)return '';
 if(urlSchoolParam){
  const paramLower=urlSchoolParam.toLowerCase();
  const matched=schoolList.find(s=>s.id.toLowerCase()===paramLower||(s.code&&s.code.toLowerCase()===paramLower));
  if(matched)return matched.id;
 }
 try{
  const saved=localStorage.getItem(STUDENT_SCHOOL_KEY)||'';
  if(saved&&schoolList.some(s=>s.id===saved))return saved;
 }catch{}
 return '';
}
export function LoginPanel({teacher,onLogin,onLoginStart}:{teacher:boolean;onLogin:(user:UserSession)=>void;onLoginStart?:()=>void}){
 const [classes,setClasses]=useState<ClassOption[]>([]),[students,setStudents]=useState<StudentOption[]>([]);
 const [pinRequired,setPinRequired]=useState(true);
 const [machine,setMachine]=useState(()=>teacher?'':resolveInitialMachine(window.location.search));
 const [rosterClassId,setRosterClassId]=useState('');
 const [rosterStatus,setRosterStatus]=useState<'open'|'chua'>('open');
 const [schoolId,setSchoolId]=useState(''),[classId,setClassId]=useState(''),[studentId,setStudentId]=useState(''),[pin,setPin]=useState('');
 const previousClass=useRef('');const lastRosterLoadAt=useRef(0);const rosterLoadingRef=useRef(false);const [rosterRevision,setRosterRevision]=useState(0);
 const [username,setUsername]=useState(''),[password,setPassword]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false),[loading,setLoading]=useState(false);

 const schools=useMemo<SchoolOption[]>(()=>{
  const map=new Map<string,SchoolOption>();
  for(const cls of classes){
   if(!cls.schoolId||map.has(cls.schoolId))continue;
   map.set(cls.schoolId,{
    id:cls.schoolId,
    label:cls.schoolLabel||cls.school||cls.schoolId,
    group:cls.parentSchool||undefined,
    code:cls.schoolCode||null
   });
  }
  return Array.from(map.values());
 },[classes]);

 const urlSchoolParam=useMemo(()=>{
  try{return new URLSearchParams(window.location.search).get('school')?.trim()||'';}
  catch{return '';}
 },[]);

 const showSchoolSelect=schools.length>1||(schools.length===1&&!!urlSchoolParam);

 const visibleClasses=useMemo(()=>{
  const list=!showSchoolSelect?classes:(!schoolId?[]:classes.filter(cls=>cls.schoolId===schoolId));
  return sortClasses(list);
 },[classes,showSchoolSelect,schoolId]);

 useEffect(()=>{
  if(teacher)return;
  const cached=readCachedClasses();
  if(cached){
   setClasses(cached);
   const initial=resolveInitialSchool(cached,urlSchoolParam);
   if(initial)setSchoolId(initial);
  }
  const controller=new AbortController();
  void apiFetch<ClassOption[]>('/api/public/classes',{signal:controller.signal})
   .then(list=>{
    if(controller.signal.aborted)return;
    writeCachedClasses(list);
    setClasses(list);
    setError('');
    setSchoolId(current=>{
     if(current&&list.some(c=>c.schoolId===current))return current;
     return resolveInitialSchool(list,urlSchoolParam);
    });
   })
   .catch(e=>{if(!controller.signal.aborted&&!cached)setError(e.message);});
  return()=>controller.abort();
 },[teacher,urlSchoolParam]);

 function handleSelectSchool(nextSchoolId:string){
  setSchoolId(nextSchoolId);
  try{
   if(nextSchoolId)localStorage.setItem(STUDENT_SCHOOL_KEY,nextSchoolId);
   else localStorage.removeItem(STUDENT_SCHOOL_KEY);
  }catch{}
  setClassId('');
  setStudentId('');
  setPin('');
  setStudents([]);
  setRosterStatus('open');
  setRosterClassId('');
 }

 useEffect(()=>{
  if(previousClass.current!==classId){
   previousClass.current=classId;
   setStudentId('');setPin('');setStudents([]);setRosterStatus('open');
  }
  if(teacher||!classId)return;
  const controller=new AbortController();
  rosterLoadingRef.current=true;lastRosterLoadAt.current=Date.now();
  setLoading(true);setRosterClassId('');setError('');
  void apiFetch<StudentRoster>(`/api/public/classes/${classId}/students`,{signal:controller.signal})
   .then(roster=>{
    if(controller.signal.aborted)return;
    setPinRequired(roster.pinRequired!==false);
    if(roster.pinRequired===false)setPin('');
    setRosterStatus(roster.status);setStudents(sortStudentsByName(roster.students));
    setStudentId(current=>roster.students.some(student=>student.id===current)?current:'');
    setRosterClassId(classId);
    lastRosterLoadAt.current=Date.now();
   })
   .catch(e=>{if(!controller.signal.aborted)setError(e.message);})
   .finally(()=>{if(!controller.signal.aborted){rosterLoadingRef.current=false;setLoading(false);}});
  return()=>{rosterLoadingRef.current=false;controller.abort();};
 },[classId,teacher,rosterRevision]);
 useEffect(()=>{
  if(teacher||!classId)return;
  let timer:ReturnType<typeof setTimeout>|undefined;
  function refresh(){
   if(document.visibilityState!=='visible'||rosterLoadingRef.current)return;
   if(Date.now()-lastRosterLoadAt.current<ROSTER_FOCUS_COOLDOWN_MS)return;
   clearTimeout(timer);
   timer=setTimeout(()=>setRosterRevision(value=>value+1),100);
  }
  window.addEventListener('focus',refresh);
  document.addEventListener('visibilitychange',refresh);
  return()=>{
   clearTimeout(timer);
   window.removeEventListener('focus',refresh);
   document.removeEventListener('visibilitychange',refresh);
  };
 },[classId,teacher]);
 const rosterReady=!!classId&&rosterClassId===classId&&!loading;

 async function submit(event:FormEvent){event.preventDefault();if(!teacher&&(!rosterReady||!studentId))return;onLoginStart?.();setError('');setBusy(true);try{
  await apiFetch(teacher?'/api/auth/login':'/api/student/login',{method:'POST',body:JSON.stringify(teacher?{username,password}:{studentId,...(pinRequired?{pin}:{})})});
  const actor=await apiFetch<UserSession>('/api/auth/me',{headers:{'X-Session-Role':teacher?'teacher':'student'}});
  onLogin(teacher?actor:{...actor,machine:machine||'0'});
 }catch(e){setError(e instanceof Error?e.message:'Chưa đăng nhập được.');}finally{setBusy(false);}}
 return <div className="entry-form">
  {!teacher&&<>
   {showSchoolSelect&&<div className="entry-field"><span>Trường / Cơ sở</span><SearchSelect label="Trường hoặc cơ sở của em" value={schoolId} onChange={handleSelectSchool} items={schools.map(s=>({id:s.id,label:s.label,group:s.group}))} placeholder="— Chọn trường/cơ sở —"/></div>}
   <div className="entry-field"><span>Lớp</span><SearchSelect label="Lớp của em" value={classId} onChange={setClassId} disabled={showSchoolSelect&&!schoolId} items={visibleClasses.map(cls=>({id:cls.id,label:cls.name,group:/^\d+\./.test(cls.name)?'Khối '+cls.name.split('.')[0]:undefined}))} placeholder={showSchoolSelect&&!schoolId?'— Chọn trường trước —':'— Chọn lớp —'}/></div>
   <div className="entry-field"><div className="reference-roster-heading"><span>Họ và tên</span><button type="button"className="reference-roster-reload"disabled={!classId||loading}onClick={()=>setRosterRevision(value=>value+1)}>↻ Tải lại danh sách</button></div><SearchSelect label="Tên của em"value={studentId}onChange={id=>{setStudentId(id);setPin('');}}disabled={!rosterReady||rosterStatus==='chua'}items={students.map(student=>({id:student.id,label:student.fullName}))}placeholder={loading?'Đang lấy danh sách…':classId?'— Chọn tên —':'— Chọn lớp trước —'}/></div>
   {rosterReady&&rosterStatus==='chua'&&<p className="form-hint" role="status">Lớp chưa được điểm danh hôm nay. Hãy báo giáo viên.</p>}
   {rosterReady&&rosterStatus==='open'&&!students.length&&<p className="form-hint">Chưa có tên trong danh sách? Em hãy báo thầy cô kiểm tra điểm danh.</p>}

  </>}
  {!teacher&&<label>Số máy<input name="student-machine" aria-label="Số máy" inputMode="numeric"
   autoComplete="off" maxLength={3} value={machine} placeholder="0"
   onChange={event=>setMachine(event.target.value.replace(/\D/g,'').slice(0,3))}/></label>}
  <form name={teacher?'teacher-login':'student-login'} autoComplete={teacher?'on':'off'}
   className="entry-credentials" onSubmit={event=>void submit(event)}>
   {teacher?<><label>Tên đăng nhập<input name="teacher-username" value={username} onChange={e=>setUsername(e.target.value)} autoComplete="username" required maxLength={80}/></label><label>Mật khẩu<input name="teacher-password" type="password" value={password} onChange={e=>setPassword(e.target.value)} autoComplete="current-password" required maxLength={1024}/></label></>:<>
   {rosterReady&&rosterStatus==='open'&&pinRequired&&<><label><span>Mã PIN gồm 4 số</span><input name="student-pin" aria-label="Mã PIN gồm 4 số" className="pin-input" type="password" inputMode="numeric" autoComplete="off" value={pin} onChange={e=>setPin(e.target.value.replace(/\D/g,'').slice(0,4))} maxLength={4} minLength={4} placeholder="• • • •" required/></label>
   <p className="form-hint"><LockKeyhole size={13}/>Mã PIN do thầy cô cấp, em giữ cho riêng mình nhé.</p></>}
   </>}
  {error&&<p role="alert" className="form-error">{error}</p>}
  <Button className="start-button" type="submit" disabled={busy||(!teacher&&(!rosterReady||!studentId||pinRequired&&pin.length!==4))}>{busy?'Đang đăng nhập…':teacher?'Đăng nhập':'Vào học'}<ArrowRight size={19}/></Button>
  </form>
 </div>;
}
export function ChangePasswordPanel({onChanged}:{onChanged:()=>void|Promise<void>}){
 const [oldPassword,setOld]=useState(''),[newPassword,setNew]=useState(''),[confirm,setConfirm]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 const [saved,setSaved]=useState(false);
 async function enter(){setError('');setBusy(true);try{await onChanged();}catch{setError('Mật khẩu đã lưu. Chưa tải lại được phiên, bạn thử vào trang giáo viên lần nữa nhé.');}finally{setBusy(false);}}
 async function submit(event:FormEvent){event.preventDefault();setError('');if(newPassword!==confirm){setError('Hai lần nhập mật khẩu mới chưa khớp.');return;}if(newPassword.length<8){setError('Mật khẩu mới cần ít nhất 8 ký tự.');return;}setBusy(true);try{await apiFetch('/api/auth/change-password',{method:'POST',body:JSON.stringify({oldPassword,newPassword})});setSaved(true);setOld('');setNew('');setConfirm('');await enter();}catch(e){setError(e instanceof Error?e.message:'Chưa đổi được mật khẩu.');}finally{setBusy(false);}}
 if(saved)return <><h2>Mật khẩu đã được đổi</h2><p className="panel-description">Bạn có thể dùng mật khẩu mới cho lần đăng nhập sau.</p>{error&&<p role="alert" className="form-error">{error}</p>}<Button className="start-button" disabled={busy} onClick={()=>void enter()}>{busy?'Đang tải…':'Vào trang giáo viên'}</Button></>;
 return <><h2>Đặt mật khẩu của bạn</h2><p className="panel-description">Hãy đổi mật khẩu tạm trước khi vào lớp học.</p><form className="entry-form" onSubmit={event=>void submit(event)}>
  <label>Mật khẩu hiện tại<input type="password" autoComplete="current-password" required value={oldPassword} onChange={e=>setOld(e.target.value)}/></label>
  <label>Mật khẩu mới<input type="password" autoComplete="new-password" minLength={8} maxLength={1024} required value={newPassword} onChange={e=>setNew(e.target.value)}/></label>
  <label>Nhập lại mật khẩu mới<input type="password" autoComplete="new-password" minLength={8} maxLength={1024} required value={confirm} onChange={e=>setConfirm(e.target.value)}/></label>
  {error&&<p role="alert" className="form-error">{error}</p>}<Button type="submit" className="start-button" disabled={busy}>{busy?'Đang lưu…':'Lưu mật khẩu mới'}</Button>
 </form></>;
}
