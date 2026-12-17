import {useEffect,useState,type FormEvent} from 'react';
import {ArrowRight,LockKeyhole} from 'lucide-react';
import {Button} from './ui/button';
import {apiFetch} from '../lib/api';
export interface UserSession{kind:'student'|'teacher';id:string;schoolId:string;displayName:string;mustChangePassword?:boolean;classId?:string}
interface ClassOption{id:string;name:string}
interface StudentOption{id:string;fullName:string}
export function LoginPanel({teacher,onLogin,onLoginStart}:{teacher:boolean;onLogin:(user:UserSession)=>void;onLoginStart?:()=>void}){
 const [classes,setClasses]=useState<ClassOption[]>([]),[students,setStudents]=useState<StudentOption[]>([]);
 const [classId,setClassId]=useState(''),[studentId,setStudentId]=useState(''),[pin,setPin]=useState('');
 const [username,setUsername]=useState(''),[password,setPassword]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false),[loading,setLoading]=useState(false);
 useEffect(()=>{if(teacher)return;const controller=new AbortController();void apiFetch<ClassOption[]>('/api/public/classes',{signal:controller.signal}).then(setClasses).catch(e=>{if(!controller.signal.aborted)setError(e.message);});return()=>controller.abort();},[teacher]);
 useEffect(()=>{setStudentId('');setPin('');setStudents([]);if(teacher||!classId)return;const controller=new AbortController();setLoading(true);setError('');void apiFetch<StudentOption[]>(`/api/public/classes/${classId}/students`,{signal:controller.signal}).then(list=>{if(!controller.signal.aborted)setStudents(list);}).catch(e=>{if(!controller.signal.aborted)setError(e.message);}).finally(()=>{if(!controller.signal.aborted)setLoading(false);});return()=>controller.abort();},[classId,teacher]);
 async function submit(event:FormEvent){event.preventDefault();onLoginStart?.();setError('');setBusy(true);try{
  await apiFetch(teacher?'/api/auth/login':'/api/student/login',{method:'POST',body:JSON.stringify(teacher?{username,password}:{studentId,pin})});
  onLogin(await apiFetch<UserSession>('/api/auth/me'));
 }catch(e){setError(e instanceof Error?e.message:'Chưa đăng nhập được.');}finally{setBusy(false);}}
 return <form onSubmit={event=>void submit(event)} className="entry-form">
  {teacher?<><label>Tên đăng nhập<input value={username} onChange={e=>setUsername(e.target.value)} autoComplete="username" required maxLength={80}/></label><label>Mật khẩu<input type="password" value={password} onChange={e=>setPassword(e.target.value)} autoComplete="current-password" required maxLength={1024}/></label></>:<>
   <label><span><b>1</b>Lớp của em</span><select aria-label="Lớp của em" value={classId} onChange={e=>setClassId(e.target.value)} required><option value="">Chọn lớp em đang học</option>{classes.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
   <label><span><b>2</b>Tên của em</span><select aria-label="Tên của em" value={studentId} onChange={e=>setStudentId(e.target.value)} disabled={!classId||loading} required><option value="">{loading?'Đang lấy danh sách…':'Chọn tên của em'}</option>{students.map(s=><option key={s.id} value={s.id}>{s.fullName}</option>)}</select></label>
   {classId&&!loading&&!students.length&&<p className="form-hint">Chưa có tên trong danh sách? Em hãy báo thầy cô kiểm tra điểm danh.</p>}
   <label><span><b>3</b>Mã PIN gồm 4 số</span><input aria-label="Mã PIN gồm 4 số" className="pin-input" type="password" inputMode="numeric" autoComplete="off" value={pin} onChange={e=>setPin(e.target.value.replace(/\D/g,'').slice(0,4))} maxLength={4} minLength={4} placeholder="• • • •" required/></label>
   <p className="form-hint"><LockKeyhole size={13}/>Mã PIN do thầy cô cấp, em giữ cho riêng mình nhé.</p>
  </>}
  {error&&<p role="alert" className="form-error">{error}</p>}
  <Button className="start-button" type="submit" disabled={busy||(!teacher&&(!studentId||pin.length!==4))}>{busy?'Đang đăng nhập…':teacher?'Đăng nhập':'Vào lớp học'}<ArrowRight size={19}/></Button>
 </form>;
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
