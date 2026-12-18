import {useEffect,useRef,useState} from 'react';
import {useLocation,useNavigate} from 'react-router-dom';
import type {UserSession} from '../../components/LoginPanel';
import {apiFetch} from '../../lib/api';
import {createStudentTransport} from '../../lib/offlineSession';
import {StudyClient,type StudentTopic} from '../../lib/studyClient';
import {studyStorage} from '../../lib/studyStorage';
import {useStudyState} from '../../lib/useStudyState';
import QuizPage from './QuizPage';
import SavedSubmission from './SavedSubmission';
import TaskSummary from './TaskSummary';
import './student-workspace.css';
function topicFrom(path:string){try{const prefix='/hoc-sinh/lam-bai/';return path.startsWith(prefix)?decodeURIComponent(path.slice(prefix.length)):null;}catch{return null;}}
export default function StudentWorkspace({user,onLogout}:{user:UserSession;onLogout:()=>void}){
 const [client,setClient]=useState<StudyClient|null>(null),[error,setError]=useState(''),[revision,setRevision]=useState(0);
 useEffect(()=>{let active=true;const owner=user.schoolId+'/'+user.id;const gate=createStudentTransport(owner,(path,method,data,expectedOwner)=>apiFetch(path,{method,headers:{'X-Study-Owner':expectedOwner},...(method==='GET'?{}:{body:JSON.stringify(data)}),signal:study.abort.signal}));const invalidate=()=>gate.invalidate();window.addEventListener('online',invalidate);window.addEventListener('offline',invalidate);const study:StudyClient=new StudyClient(owner,studyStorage,gate.send);setClient(null);setError('');void study.init().then(()=>{if(active)setClient(study);}).catch(e=>{study.stop();if(active)setError(e.message);});return()=>{active=false;window.removeEventListener('online',invalidate);window.removeEventListener('offline',invalidate);study.stop();};},[user.schoolId,user.id,revision]);
 if(error)return <div className="study-selector"><h2>Chưa mở được góc học tập</h2><p role="alert" className="form-error">{error}</p><button className="study-blue-button" onClick={()=>setRevision(v=>v+1)}>Thử lại</button></div>;
 if(!client)return <p role="status">Đang chuẩn bị góc học tập của em…</p>;
 return <StudyArea client={client} user={user} onLogout={onLogout}/>;
}
export function StudyArea({client,user,onLogout}:{client:StudyClient;user:UserSession;onLogout:()=>void}){
 const state=useStudyState(client),location=useLocation(),navigate=useNavigate(),topic=topicFrom(location.pathname);
 const [loading,setLoading]=useState(true),[loadError,setLoadError]=useState(''),[opening,setOpening]=useState(false),[openError,setOpenError]=useState(''),[openRevision,setOpenRevision]=useState(0),[course,setCourse]=useState(''),[selected,setSelected]=useState('');const machine=state.machine||'';
 const confirmed=Object.values(state.jobs).filter(job=>job.state==='sent').length;
 const mode=useRef({fresh:false,preferServer:false});const [savedJob,setSavedJob]=useState<string|null>(null);
 useEffect(()=>{let active=true;void client.loadToday().catch(e=>{if(active)setLoadError(e.message);}).finally(()=>{if(active)setLoading(false);});return()=>{active=false;};},[client,confirmed]);
 useEffect(()=>{if(!topic)return;let active=true;const request=mode.current;mode.current={fresh:false,preferServer:false};setOpening(true);setOpenError('');void client.open(topic,request.fresh,request.preferServer).catch(e=>{if(active)setOpenError(e.message);}).finally(()=>{if(active)setOpening(false);});return()=>{active=false;};},[client,topic,openRevision]);
 const needsWork=client.pending()||Object.keys(state.entries).some(id=>{const e=state.entries[id];return e.seq>e.ack&&!client.locked(id);});
 useEffect(()=>{const sync=()=>{void client.flush().catch(()=>{});for(const [id,e]of Object.entries(client.view().entries))if(e.seq>e.ack&&!client.locked(id))void client.syncDraft(id).catch(()=>{});};window.addEventListener('online',sync);const interval=needsWork?setInterval(sync,15000):null;return()=>{window.removeEventListener('online',sync);if(interval)clearInterval(interval);};},[client,needsWork]);
 useEffect(()=>{void client.flush().catch(()=>{});const leave=(e:BeforeUnloadEvent)=>{if(client.dirty()){e.preventDefault();}};window.addEventListener('beforeunload',leave);const visibility=()=>{if(document.visibilityState==='hidden')for(const [id,e]of Object.entries(client.view().entries))if(e.seq>e.ack&&!client.locked(id))void client.syncDraft(id).catch(()=>{});};document.addEventListener('visibilitychange',visibility);return()=>{window.removeEventListener('beforeunload',leave);document.removeEventListener('visibilitychange',visibility);};},[client]);
 function begin(id:string,fresh=false,preferServer=false){if(fresh&&!window.confirm('Bắt đầu lượt mới? Các đáp án lượt cũ sẽ không chuyển sang lượt mới.'))return;if(preferServer&&!window.confirm('Đọc lại nháp máy chủ? Bản trên máy hiện tại sẽ được giữ riêng để đối chiếu.'))return;mode.current={fresh,preferServer};setOpenRevision(v=>v+1);navigate('/hoc-sinh/lam-bai/'+encodeURIComponent(id));}
 function close(){if(topic)void client.syncDraft(topic).catch(()=>{});navigate('/');}
 if(topic){if(opening)return <div className="study-opening" role="status">Đang mở bài làm…</div>;if(openError)return <div className="study-opening"><h2>Chưa mở được lượt làm</h2><p role="alert" className="form-error">{openError}</p><div><button className="study-blue-button" onClick={()=>begin(topic,false,true)}>Mở lại từ máy chủ</button><button className="study-red-button" onClick={()=>begin(topic,true)}>Bắt đầu lượt mới</button><button onClick={close}>Về danh sách bài</button></div></div>;return <QuizPage client={client} topicId={topic} machine={machine} onClose={close} onFresh={()=>begin(topic,true)} onReauthenticate={onLogout} onReadServer={()=>begin(topic,false,true)}/>;}
 const topics=state.topics||[],subjects=[...new Set(topics.map(t=>t.chude))],jobs=Object.values(state.jobs),waiting=jobs.filter(j=>j.state!=='sent');
 return <div className="study-selector"><h2>Chọn bài test để bắt đầu</h2><p className="study-greeting">Xin chào <b>{user.displayName}</b>. <button onClick={onLogout}>Đổi học sinh</button></p><ol className="study-steps"><li className={course?'done':''}>1 Chọn môn</li><li className={selected?'done':''}>2 Chọn bài</li><li>3 Mở bài</li></ol>
  {client.error&&<p className="study-notice">{client.error}</p>}{loadError&&<p role="alert" className="form-error">{loadError}</p>}
  <div className="study-pickers"><label>Môn học<select aria-label="Môn học" value={course} onChange={e=>{setCourse(e.target.value);setSelected('');}}><option value="">— Chọn môn —</option><option value="ic3">IC3 GS6 Spark</option></select></label><label>Bài test<select aria-label="Bài test" disabled={!course||loading||!topics.length} value={selected} onChange={e=>setSelected(e.target.value)}><option value="">{loading?'— Đang tải… —':topics.length?'— Chọn bài —':'— Chưa có bài được mở —'}</option>{subjects.map(subject=><optgroup key={subject} label={subject}>{topics.filter(t=>t.chude===subject).map(t=><option key={t.id} value={t.id}>{t.chude} — {t.test}</option>)}</optgroup>)}</select></label><label>Số máy (nếu có)<input aria-label="Số máy" inputMode="numeric" maxLength={3} value={machine} onChange={e=>client.setMachine(e.target.value.replace(/\D/g,'').slice(0,3))} placeholder="Ví dụ: 12"/></label></div>
  <div className="study-open-actions"><button className="study-red-button" disabled={!selected} onClick={()=>begin(selected)}>Mở bài làm</button><button className="study-link" onClick={()=>{setLoading(true);setLoadError('');void client.loadToday().catch(e=>setLoadError(e.message)).finally(()=>setLoading(false));}}>↻ Tải lại danh sách</button></div>
  <TaskSummary today={state.today}error={!!loadError}onReload={()=>{setLoadError('');void client.loadToday().catch(error=>setLoadError(error.message));}}onReport={async no=>{setLoadError('');try{await client.reportTask(no,machine);}catch(error){setLoadError((error as Error).message);}}}/>
  {!!waiting.length&&<section className="study-local-history"><h3>Bài đang giữ trên máy</h3>{waiting.map(j=><div key={j.payload.attemptId}><span>{j.title}</span><b>{j.state==='pending'?'Chờ gửi':j.state==='auth'?'Cần đăng nhập lại':j.state==='expired'?'Hết hạn':'Cần kiểm tra'}</b><button onClick={()=>setSavedJob(j.payload.attemptId)}>Xem bản lưu</button></div>)}</section>}
  {!!jobs.filter(j=>j.state==='sent').length&&<section className="study-local-history"><h3>Bài đã gửi trên máy này</h3>{jobs.filter(j=>j.state==='sent').map(j=><div key={j.payload.attemptId}><span>{j.title}</span><b>{j.result?.score} / 1000</b></div>)}</section>}
  {savedJob&&state.jobs[savedJob]&&<SavedSubmission job={state.jobs[savedJob]} onClose={()=>setSavedJob(null)}/>}
 </div>;
}
