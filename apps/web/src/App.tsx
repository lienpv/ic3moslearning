import { lazy,Suspense,useEffect,useState,useRef } from 'react';
import { BookOpen, Check, Keyboard, Monitor, RefreshCw, ShieldCheck, Sparkles,LogOut } from 'lucide-react';
import { Button } from './components/ui/button';
import {BrowserRouter,Link,useLocation,useNavigate} from 'react-router-dom';
import {LoginPanel,ChangePasswordPanel,type UserSession} from './components/LoginPanel';
import FullscreenButton from './components/FullscreenButton';
const StudentWorkspace=lazy(()=>import('./pages/student/StudentWorkspace'));
const TeacherWorkspace=lazy(()=>import('./components/TeacherWorkspace').then(module=>({default:module.TeacherWorkspace})));
import {apiFetch,ApiError} from './lib/api';
import {rememberStudent,readStudent,forgetStudent} from './lib/offlineSession';
import './student-reference.css';

export default function App(){
 return <BrowserRouter><LearningApp/></BrowserRouter>;
}
function LearningApp(){
 const [connection,setConnection]=useState<'checking'|'ready'|'offline'>('checking');
 const [user,setUser]=useState<UserSession|null>(null),[sessionError,setSessionError]=useState('');
 const authGeneration=useRef(0);
 const [savedStudent,setSavedStudent]=useState<UserSession|null>(null),[offlineMode,setOfflineMode]=useState(false),[offlineReady,setOfflineReady]=useState(false);
 const location=useLocation(),navigate=useNavigate(),teacher=location.pathname.startsWith('/giao-vien');
 const [restoringSession,setRestoringSession]=useState<boolean>(()=>!teacher&&(!!readStudent()||location.pathname.startsWith('/hoc-sinh/')));
 const management=user?.kind==='teacher'&&!user.mustChangePassword;
 async function reload(){const generation=++authGeneration.current,actor=await apiFetch<UserSession>('/api/auth/me');if(generation!==authGeneration.current)return;setUser(actor);navigate(actor.mustChangePassword?'/giao-vien/doi-mat-khau':'/giao-vien',{replace:true});}
 function loggedIn(actor:UserSession){authGeneration.current++;setRestoringSession(false);rememberStudent(actor);setSavedStudent(null);setOfflineMode(false);setUser(actor);navigate(actor.kind==='teacher'?(actor.mustChangePassword?'/giao-vien/doi-mat-khau':'/giao-vien'):'/',{replace:true});}
 async function logout(){const generation=++authGeneration.current;try{await apiFetch('/api/auth/logout',{method:'POST',body:'{}',headers:{'X-Session-Role':user?.kind??(teacher?'teacher':'student')}});if(generation!==authGeneration.current)return;forgetStudent();setSavedStudent(null);setOfflineMode(false);setUser(null);navigate(user?.kind==='teacher'?'/giao-vien':'/',{replace:true});}catch(e){setSessionError(e instanceof Error?e.message:'Chưa đăng xuất được.');}}
 async function check(){setConnection('checking');try{const response=await fetch('/api/health',{cache:'no-store'});const result=await response.json();setConnection(response.ok&&result.ok&&result.db?'ready':'offline');}catch{setConnection('offline');}}
 useEffect(()=>{
  let active=true,retries=0,retryTimer:ReturnType<typeof setTimeout>|undefined;
  async function restore(){
   const generation=++authGeneration.current;void check();
   try{const actor=await apiFetch<UserSession>('/api/auth/me');if(!active||generation!==authGeneration.current)return;
    retries=0;
    if(actor?.kind!=='teacher'&&actor?.kind!=='student')return;
    rememberStudent(actor);setSavedStudent(null);setOfflineMode(false);setUser(actor);
    const path=window.location.pathname;
    if(actor.kind==='teacher'){if(actor.mustChangePassword)navigate('/giao-vien/doi-mat-khau',{replace:true});else if(!path.startsWith('/giao-vien')||path==='/giao-vien/doi-mat-khau')navigate('/giao-vien',{replace:true});}
    else if(path.startsWith('/giao-vien'))navigate('/',{replace:true});
   }catch(error){if(!active||generation!==authGeneration.current)return;
    if(error instanceof ApiError&&(error.status===0||error.status>=500||error.status===429)){
     if(!window.location.pathname.startsWith('/giao-vien'))setSavedStudent(readStudent());
     if((error.status>=500||error.status===429)&&retries<2){
      retries++;
      clearTimeout(retryTimer);
      retryTimer=setTimeout(()=>{if(active&&generation===authGeneration.current)void restore();},1500);
     }
    }
    else if(error instanceof ApiError&&[401,403].includes(error.status)){forgetStudent();setSavedStudent(null);setOfflineMode(false);setUser(null);}
   }finally{
    if(active&&generation===authGeneration.current)setRestoringSession(false);
   }
  }
  void restore();window.addEventListener('online',restore);return()=>{active=false;clearTimeout(retryTimer);window.removeEventListener('online',restore);};
 },[]);
 useEffect(()=>{if(!import.meta.env.PROD||!('serviceWorker' in navigator))return;let active=true;
  void navigator.serviceWorker.register('/offline-worker.js',{scope:'/',updateViaCache:'none'}).then(()=>navigator.serviceWorker.ready).then(()=>{if(active)setOfflineReady(true);}).catch(()=>{});
  return()=>{active=false;};
 },[]);
 const running=user?.kind==='student'&&location.pathname.startsWith('/hoc-sinh/lam-bai/');
 if(!teacher&&!management)return <div className={'student-reference'+(running?' reference-running':'')} data-offline-ready={offlineReady}>
  {!running&&<header className="reference-hero"><b>Bộ câu hỏi ôn luyện IC3/MOS</b></header>}
  <main className={running?'reference-runner':'reference-card'} aria-label={user?'Khu vực lớp học':'Đăng nhập học sinh'}>
   {sessionError&&<p role="alert" className="form-error">{sessionError}</p>}
   {offlineMode&&user?.kind==='student'&&<p className="study-notice" role="status">Đang làm bản lưu trên máy. Cần kết nối và xác nhận tài khoản để gửi bài.</p>}
   {user?<Suspense fallback={<p role="status">Đang mở góc học tập…</p>}><StudentWorkspace key={user.schoolId+'/'+user.id} user={user} onLogout={()=>void logout()}/></Suspense>:restoringSession?<p role="status">Đang khôi phục phiên học của em…</p>:<>
    <h2>Đăng nhập</h2><p className="reference-description">Chọn lớp, rồi chọn họ và tên của em. Có thể gõ để tìm nhanh.</p>
    {savedStudent&&<div className="study-notice"><p>Mất kết nối. Em có thể tiếp tục bài đã lưu trong tab này.</p><button className="study-blue-button" onClick={()=>{authGeneration.current++;setRestoringSession(false);setUser(savedStudent);setOfflineMode(true);}}>Tiếp tục bài đã lưu của {savedStudent.displayName}</button></div>}
    <LoginPanel teacher={false} onLoginStart={()=>{authGeneration.current++;setRestoringSession(false);forgetStudent();setSavedStudent(null);}} onLogin={loggedIn}/>
   </>}
   {connection==='offline'&&<div className="reference-connection" aria-live="polite"><strong>Chưa kết nối máy chủ</strong><Button variant="ghost" size="sm" onClick={()=>void check()} aria-label="Thử kết nối lại"><RefreshCw size={16}/></Button></div>}
  </main><FullscreenButton/>
 </div>;
 return <div className={management?'app-shell teacher-shell management-shell':teacher?'app-shell teacher-shell teacher-auth-shell':'app-shell student-shell'+(user?.kind==='student'&&location.pathname.startsWith('/hoc-sinh/lam-bai/')?' quiz-running':'')}>
  <header className="site-header"><Link className="brand" to="/" aria-label="IC3 Learning, trang chủ"><span className="brand-symbol"><Monitor size={24}/></span><span>IC3<span className="brand-light"> Learning</span></span></Link><span className="header-note">Cùng em khám phá thế giới số</span>{user?<Button className="teacher-label" variant="ghost" size="sm" onClick={()=>void logout()}><LogOut size={16}/>Đăng xuất</Button>:<Link className="teacher-label" to={teacher?'/':'/giao-vien'}><ShieldCheck size={17}/>{teacher?'Dành cho học sinh':'Góc giáo viên'}</Link>}</header>
  {!teacher&&!management&&<section className="student-hero"><h1>Bộ câu hỏi ôn luyện IC3/MOS</h1><p>Chọn lớp, tìm tên và bắt đầu ôn luyện</p></section>}
  {sessionError&&<p role="alert" className="form-error">{sessionError}</p>}{offlineMode&&user?.kind==='student'&&<p className="study-notice" role="status">Đang làm bản lưu trên máy. Cần kết nối và xác nhận tài khoản để gửi bài.</p>}
  <main className={management?'teacher-main':'welcome-layout'}>
   {!management&&<section className="welcome-copy"><span className="lesson-tag"><Sparkles size={17}/>Mỗi ngày một điều mới</span><h1>Chào em,<br/>cùng khám phá<br/>thế giới máy tính!</h1><p>Chọn lớp học của mình, luyện tập từng chút<br className="desktop-break"/> và tự tin hơn sau mỗi bài học.</p>
    <div className="computer-scene" aria-hidden="true"><div className="scene-sticker"><Check size={17}/>Em làm được!</div><div className="screen-frame"><div className="screen-dots"><i/><i/><i/></div><div className="screen-content"><span className="screen-cursor">&gt;_</span><span>Xin chào,<br/><strong>nhà khám phá nhỏ.</strong></span><Sparkles className="screen-spark"/></div></div><div className="screen-neck"/><div className="keyboard"><span>Ctrl</span><span>cùng</span><span>nhau</span><span className="yellow-key">học</span><span className="space-key">thêm một điều hay</span><span>↵</span></div><div className="scene-pencil"/></div>
    <div className="small-promise"><BookOpen size={19}/><span>Học chậm một chút cũng được. Cứ thử nhé!</span></div>
   </section>}
   <section className={management?'teacher-workspace':'entry-panel'} aria-label={user?'Khu vực lớp học':teacher?'Đăng nhập giáo viên':'Đăng nhập học sinh'}>{!management&&<div className="panel-icon"><Keyboard size={29}/></div>}
    {user?user.mustChangePassword?<ChangePasswordPanel onChanged={reload}/>:user.kind==='teacher'?<Suspense fallback={<p role="status">Đang mở khu vực giáo viên…</p>}><TeacherWorkspace user={user} onLogout={()=>void logout()}/></Suspense>:<Suspense fallback={<p role="status">Đang mở góc học tập…</p>}><StudentWorkspace key={user.schoolId+'/'+user.id} user={user} onLogout={()=>void logout()}/></Suspense>:<><h2>{teacher?'Góc giáo viên':'Lớp học của em'}</h2><p className="panel-description">{teacher?'Đăng nhập để chuẩn bị giờ học.':'Chọn lớp, tìm tên, rồi nhập mã PIN của em.'}</p>{!teacher&&savedStudent&&<div className="study-notice"><p>Mất kết nối. Em có thể tiếp tục bài đã lưu trong tab này.</p><button className="study-blue-button" onClick={()=>{authGeneration.current++;setUser(savedStudent);setOfflineMode(true);}}>Tiếp tục bài đã lưu của {savedStudent.displayName}</button></div>}<LoginPanel key={teacher?'teacher':'student'} teacher={teacher} onLoginStart={()=>{authGeneration.current++;forgetStudent();setSavedStudent(null);}} onLogin={loggedIn}/></>}
    {connection!=='ready'&&<div className="connection-box" aria-live="polite"><span className={'connection-dot '+connection}/><strong>{connection==='offline'?'Chưa kết nối máy chủ':'Đang kết nối lớp học…'}</strong>{connection==='offline'&&<Button variant="ghost" size="sm" onClick={()=>void check()} aria-label="Thử kết nối lại"><RefreshCw size={16}/></Button>}</div>}
    {offlineReady&&user?.kind==='student'&&<p className="form-hint">Giao diện đã sẵn sàng để mở lại khi mất mạng.</p>}{connection==='offline'&&<p className="setup-notice">Em thử kết nối lại. Nếu vẫn chưa được, hãy báo thầy cô.</p>}
   </section>
  </main><footer className="site-footer"><span>IC3 Learning</span><span>Một góc học tập nhỏ, dành cho những khám phá lớn.</span></footer>
 </div>;
}
