import QuizLoading from './QuizLoading';
import {useCallback,useEffect,useLayoutEffect,useRef,useState} from 'react';
import {useLocation,useNavigate} from 'react-router-dom';
import type {UserSession} from '../../components/LoginPanel';
import {apiFetch} from '../../lib/api';
import {createStudentTransport,readStudent} from '../../lib/offlineSession';
import {inspectStudentAnswer} from '../../../../../packages/shared/src';
import {StudyClient,type StudentTopic} from '../../lib/studyClient';
import {studyStorage} from '../../lib/studyStorage';
import {useStudyState} from '../../lib/useStudyState';
import QuizPage from './QuizPage';
import {useConfirmDialog} from './ConfirmationDialog';
import SubmittedReviewPage from './SubmittedReviewPage';
import type {StudentReview} from '../../../../../packages/shared/src/quiz';
import SavedSubmission from './SavedSubmission';
import HistoryDrawer from './HistoryDrawer';
import type{ReactNode}from'react';
import TaskSummary from './TaskSummary';
import './student-workspace.css';
function topicFrom(path:string){try{const prefix='/hoc-sinh/lam-bai/';return path.startsWith(prefix)?decodeURIComponent(path.slice(prefix.length)):null;}catch{return null;}}
export default function StudentWorkspace({user,onLogout}:{user:UserSession;onLogout:()=>void}){
 const currentLocation=useLocation();
 const [client,setClient]=useState<StudyClient|null>(null),[error,setError]=useState(''),[revision,setRevision]=useState(0);
 useEffect(()=>{let active=true;const owner=user.schoolId+'/'+user.id;const gate=createStudentTransport(owner,(path,method,data,expectedOwner)=>apiFetch(path,{method,headers:{'X-Study-Owner':expectedOwner},...(method==='GET'?{}:{body:JSON.stringify(data)}),signal:study.abort.signal}));const invalidate=()=>gate.invalidate();window.addEventListener('online',invalidate);window.addEventListener('offline',invalidate);const study:StudyClient=new StudyClient(owner,studyStorage,gate.send);setClient(null);setError('');void study.init().then(()=>{
  if(!active)return;
  const remembered=readStudent();
  const loginMachine=user.machine??(remembered?.id===user.id&&remembered.schoolId===user.schoolId?remembered.machine:undefined);
  study.setMachine(loginMachine??(study.view().machine||'0'));
  setClient(study);
 }).catch(e=>{study.stop();if(active)setError(e.message);});return()=>{active=false;window.removeEventListener('online',invalidate);window.removeEventListener('offline',invalidate);study.stop();};},[user.schoolId,user.id,revision]);
 if(error)return <div className="study-selector"><h2>Chưa mở được góc học tập</h2><p role="alert" className="form-error">{error}</p><button className="study-blue-button" onClick={()=>setRevision(v=>v+1)}>Thử lại</button></div>;
 if(!client)return currentLocation.pathname.startsWith('/hoc-sinh/lam-bai/')?<QuizLoading/>:<p role="status">Đang chuẩn bị góc học tập của em…</p>;
 return <StudyArea client={client} user={user} onLogout={onLogout}/>;
}
export function StudyArea({client,user,onLogout}:{client:StudyClient;user:UserSession;onLogout:()=>void}){
 const {ask,confirmation,cancel}=useConfirmDialog();
 const [reviewId,setReviewId]=useState<string|null>(null),[reviewData,setReviewData]=useState<StudentReview|undefined>(),[reviewError,setReviewError]=useState(''),[reviewRevision,setReviewRevision]=useState(0);
 useEffect(()=>{if(!reviewId)return;let active=true;setReviewData(undefined);setReviewError('');void client.loadReview(reviewId).then(data=>{if(active)setReviewData(data);}).catch(error=>{if(active)setReviewError(error instanceof Error?error.message:'Chưa mở được bài làm.');});return()=>{active=false;};},[client,reviewId,reviewRevision]);
 const state=useStudyState(client),location=useLocation(),navigate=useNavigate(),topic=topicFrom(location.pathname);
 const routeKey=useRef(location.key);useLayoutEffect(()=>{routeKey.current=location.key;cancel();},[location.key,cancel]);
 const [loading,setLoading]=useState(true),[loadError,setLoadError]=useState(''),[reportError,setReportError]=useState(''),[opening,setOpening]=useState(false),[openError,setOpenError]=useState(''),[openRevision,setOpenRevision]=useState(0),[course,setCourse]=useState(''),[selected,setSelected]=useState('');const machine=state.machine||'0';
 const topics=state.topics||[],programKey=(t:StudentTopic)=>t.programId&&t.programTitle?t.programId:'ic3';
 const programs=[...new Map(topics.map(t=>[programKey(t),t.programTitle||('IC3 GS6 Spark'+(state.today?.grade?' Level '+(state.today.grade-2)+' (Khối '+state.today.grade+')':''))])).entries()];
 const filteredTopics=topics.filter(t=>programKey(t)===course),subjects=[...new Set(filteredTopics.map(t=>t.chude))];
 useEffect(()=>{if(course&&!programs.some(([id])=>id===course)){setCourse('');setSelected('');}else if(selected&&!filteredTopics.some(t=>t.id===selected))setSelected('');},[state.topics,course,selected]);
 const confirmed=Object.values(state.jobs).filter(job=>job.state==='sent').length;
 const mode=useRef({fresh:false,preferServer:false}),todayRequest=useRef(0),initialTodayLoad=useRef(true);const [savedJob,setSavedJob]=useState<string|null>(null),[historyOpen,setHistoryOpen]=useState(false);
 const reloadToday=useCallback(async(showLoading=false)=>{const request=++todayRequest.current;setLoadError('');if(showLoading)setLoading(true);try{await client.loadToday();if(request===todayRequest.current)setLoadError('');}catch(error){if(request===todayRequest.current)setLoadError(error instanceof Error?error.message:'Không tải được nhiệm vụ bài học.');}finally{if(showLoading&&request===todayRequest.current){initialTodayLoad.current=false;setLoading(false);}}},[client]);
 useEffect(()=>{void reloadToday(initialTodayLoad.current);return()=>{todayRequest.current++;};},[reloadToday,confirmed]);
 useEffect(()=>{if(!topic)return;let active=true;const request=mode.current;mode.current={fresh:false,preferServer:false};setOpening(true);setOpenError('');void client.open(topic,request.fresh,request.preferServer).catch(e=>{if(active)setOpenError(e.message);}).finally(()=>{if(active)setOpening(false);});return()=>{active=false;};},[client,topic,openRevision]);
 const hasPendingSubmission=client.pending();
 const hasDirtyDraft=Object.keys(state.entries).some(id=>{const e=state.entries[id];return e.seq>e.ack&&!client.locked(id);});
 const draftRetryMs=client.localSaveFailed?15000:45000;
 useEffect(()=>{
  const syncSubmissions=()=>{void client.flush().catch(()=>{});};
  const syncDrafts=()=>{for(const [id,e]of Object.entries(client.view().entries))if(e.seq>e.ack&&!client.locked(id))void client.syncDraft(id).catch(()=>{});};
  const syncAll=()=>{syncSubmissions();syncDrafts();};
  window.addEventListener('online',syncAll);
  const subInterval=hasPendingSubmission?setInterval(syncSubmissions,15000):null;
  const draftInterval=hasDirtyDraft?setInterval(syncDrafts,draftRetryMs):null;
  return()=>{window.removeEventListener('online',syncAll);if(subInterval)clearInterval(subInterval);if(draftInterval)clearInterval(draftInterval);};
 },[client,hasPendingSubmission,hasDirtyDraft,draftRetryMs]);
 useEffect(()=>{void client.flush().catch(()=>{});const leave=(e:BeforeUnloadEvent)=>{if(client.dirty()){e.preventDefault();}};window.addEventListener('beforeunload',leave);const visibility=()=>{if(document.visibilityState==='hidden')for(const [id,e]of Object.entries(client.view().entries))if(e.seq>e.ack&&!client.locked(id))void client.syncDraft(id).catch(()=>{});};document.addEventListener('visibilitychange',visibility);const pagehide=()=>{for(const draft of client.pendingDraftsForKeepalive()){try{void fetch('/api/student/drafts/'+encodeURIComponent(draft.topic),{method:'PUT',credentials:'same-origin',keepalive:true,headers:{'Content-Type':'application/json','X-Session-Role':'student','X-Study-Owner':client.owner},body:JSON.stringify({attemptId:draft.attemptId,seq:draft.seq,answers:draft.answers})});}catch{}}};window.addEventListener('pagehide',pagehide);return()=>{window.removeEventListener('beforeunload',leave);document.removeEventListener('visibilitychange',visibility);window.removeEventListener('pagehide',pagehide);};},[client]);
 async function begin(id:string,fresh=false,preferServer=false){const route=routeKey.current;if(fresh&&!await ask({message:'Bắt đầu lượt mới? Các đáp án lượt cũ sẽ không chuyển sang lượt mới.',confirmLabel:'BẮT ĐẦU LƯỢT MỚI',cancelLabel:'QUAY LẠI'}))return;if(preferServer&&!await ask({message:'Đọc lại nháp máy chủ? Bản trên máy hiện tại sẽ được giữ riêng để đối chiếu.',confirmLabel:'ĐỌC NHÁP MÁY CHỦ',cancelLabel:'QUAY LẠI'}))return;if(routeKey.current!==route)return;mode.current={fresh,preferServer};setOpenRevision(v=>v+1);navigate('/hoc-sinh/lam-bai/'+encodeURIComponent(id));}
 function close(){if(topic)void client.syncDraft(topic).catch(()=>{});navigate('/');}
 async function report(no:number){setReportError('');try{await client.reportTask(no,machine);}catch(error){setReportError(error instanceof Error?error.message:'Chưa báo được nhiệm vụ hoàn thành.');}}
 function openReview(id:string){setHistoryOpen(false);setReviewData(undefined);setReviewError('');setReviewId(id);}
 function frame(content:ReactNode){return <><button className="student-history-trigger"aria-label="Lịch sử làm bài hôm nay"onClick={()=>setHistoryOpen(true)}>☰</button><div className="study-content-slot"hidden={!!reviewId}>{content}</div>{reviewId&&<SubmittedReviewPage key={reviewId}client={client}data={reviewData}error={reviewError}onClose={()=>{setReviewId(null);setReviewData(undefined);}}onRetry={()=>setReviewRevision(value=>value+1)}/>}{confirmation}{historyOpen&&<HistoryDrawer today={state.today}userName={user.displayName}jobs={state.jobs}onClose={()=>setHistoryOpen(false)}onReview={openReview}onSaved={id=>{setHistoryOpen(false);setSavedJob(id);}}onReport={report}onReload={reloadToday}error={!!loadError}reportError={reportError}/>} {savedJob&&state.jobs[savedJob]&&<SavedSubmission job={state.jobs[savedJob]}onClose={()=>setSavedJob(null)}/>}</>;}
 if(topic){if(opening)return <QuizLoading/>;if(openError)return frame(<div className="study-opening"><h2>Chưa mở được lượt làm</h2><p role="alert" className="form-error">{openError}</p><div><button className="study-blue-button" onClick={()=>begin(topic,false,true)}>Mở lại từ máy chủ</button><button className="study-red-button" onClick={()=>begin(topic,true)}>Bắt đầu lượt mới</button><button onClick={close}>Về danh sách bài</button></div></div>);return frame(<QuizPage client={client} topicId={topic} machine={machine} studentName={user.displayName} onClose={close} onFresh={()=>begin(topic,true)} onReauthenticate={onLogout} onReadServer={()=>begin(topic,false,true)}onReview={openReview}onReport={report}reportError={reportError}/>);}

 const resumableEntries=Object.entries(state.entries).flatMap(([id,entry])=>{
  if(entry.terminal)return [];
  if(state.today?.day&&entry.attempt.day!==state.today.day)return [];
  const job=state.jobs[entry.attempt.attemptId];
  const needsSubmit=!!job&&['pending','auth','rejected'].includes(job.state);
  const answeredCount=entry.attempt.questions.filter(q=>inspectStudentAnswer(q,entry.answers[q.id])==='complete').length;
  if(!needsSubmit&&(job||answeredCount<1))return [];
  return [{id,entry,needsSubmit,answeredCount,total:entry.attempt.questions.length,updatedAt:entry.updatedAt??0}];
 }).sort((a,b)=>b.updatedAt-a.updatedAt);
 return frame(<div className="study-selector"><h2>Chọn bài test để bắt đầu</h2><p className="study-greeting">Xin chào <b>{user.displayName}</b>{state.today?.className?', lớp '+state.today.className:''}. <button onClick={onLogout}>Đổi học sinh</button></p><ol className="study-steps"><li className="done">1 Chọn môn</li><li className={course?'done':''}>2 Chọn bài</li><li className={selected?'done':''}>3 Mở bài</li></ol>
  {client.error&&<p className="study-notice">{client.error}</p>}{loadError&&<p role="alert" className="form-error">{loadError}</p>}{reportError&&!historyOpen&&<p role="alert" className="form-error">{reportError}</p>}
  {resumableEntries.length>0&&<div className="study-notice" role="status">{resumableEntries.map(item=><div key={item.id} style={{display:'flex',alignItems:'center',justifyContent:'space-between',gap:12,flexWrap:'wrap',marginTop:6}}><span><strong>{item.needsSubmit?'Bài đang chờ gửi':'Bài đang làm dở'}:</strong> {item.entry.attempt.topic.chude} - {item.entry.attempt.topic.test} (Đã trả lời {item.answeredCount}/{item.total} câu)</span><button type="button" className="study-blue-button" onClick={()=>begin(item.id)}>{item.needsSubmit?'Mở để gửi bài':'Làm tiếp bài này'}</button></div>)}</div>}
  <div className="study-pickers"><label>Môn học<select aria-label="Môn học" value={course} onChange={e=>{setCourse(e.target.value);setSelected('');}}><option value="">— Chọn môn —</option>{programs.map(([id,title])=><option key={id}value={id}>{title}</option>)}</select></label><label>Bài test<select aria-label="Bài test" disabled={!course||loading||!topics.length} value={selected} onChange={e=>setSelected(e.target.value)}><option value="">{loading?'— Đang tải… —':topics.length?'— Chọn bài —':'— Chưa có bài được giao —'}</option>{subjects.map(subject=><optgroup key={subject} label={subject}>{filteredTopics.filter(t=>t.chude===subject).map(t=><option key={t.id} value={t.id}>{t.chude} - {t.test}</option>)}</optgroup>)}</select></label></div>
  <div className="study-open-actions"><button className="study-red-button" disabled={!selected} onClick={()=>begin(selected)}>Mở bài làm</button></div>
  <TaskSummary today={state.today}error={!!loadError}onReload={reloadToday}onReport={report}/>
 </div>);
}
