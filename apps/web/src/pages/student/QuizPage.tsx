import QuizSelect from './QuizSelect';
import QuizLoading from './QuizLoading';
import {useMemo,useState,useEffect,useRef} from 'react';
import {Bookmark,ChevronLeft,ChevronRight,Menu,X} from 'lucide-react';
import type {StudyClient} from '../../lib/studyClient';
import {useStudyState} from '../../lib/useStudyState';
import {shuffleWithSeed} from '../../lib/shuffle';
import {inspectStudentAnswer,validateStudentAnswers,type Dot} from '../../../../../packages/shared/src';
import {quizOptions} from '../../lib/quizOrder';
import './student-quiz.css';
import {useConfirmDialog} from './ConfirmationDialog';
import ResultTaskReport from './ResultTaskReport';
import PrivateQuizImage from './PrivateQuizImage';
import QuestionHot from './components/QuestionHot';
import QuestionMatch from './components/QuestionMatch';
import StudentScheduleBar from './components/StudentScheduleBar';
import AiBox from './components/AiBox';
import ExamOverlay from '../../components/ExamOverlay';
import {examClient} from '../../lib/examClient';
import {attachExamGuard,isFullscreenActive} from '../../lib/examGuard';
import {useExamRuntime} from '../../lib/useExamRuntime';
export interface QuizPageProps{client:StudyClient;topicId:string;machine:string;studentName?:string;onClose:()=>void;onFresh:()=>void;onReauthenticate:()=>void;onReadServer?:()=>void;onReview?:(id:string)=>void;onReport?:(no:number)=>Promise<void>;reportError?:string}
function ImageZoom({client,versionId,path,onClose}:{client:StudyClient;versionId:string;path:string;onClose:()=>void}){const dialog=useRef<HTMLDialogElement>(null);useEffect(()=>{dialog.current?.showModal();return()=>dialog.current?.close();},[]);return <dialog ref={dialog} className="study-zoom" onCancel={e=>{e.preventDefault();onClose();}}><button aria-label="Đóng ảnh" onClick={onClose}><X/></button><PrivateQuizImage client={client}versionId={versionId}path={path}alt="Ảnh câu hỏi phóng to"className=""/></dialog>;}
export default function QuizPage({client,topicId,machine,studentName,onClose,onFresh,onReauthenticate,onReadServer,onReview,onReport,reportError}:QuizPageProps){
 const {ask,confirmation}=useConfirmDialog();
 const state=useStudyState(client),entry=state.entries[topicId],attempt=entry?.attempt,[position,setPosition]=useState(0),[outline,setOutline]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState(''), [zoom,setZoom]=useState<string|null>(null);
 const [rightRail,setRightRail]=useState<HTMLDivElement|null>(null);
 const activeExam=!!attempt&&!state.jobs[attempt.attemptId]?.result;
 const exam=useExamRuntime(topicId,attempt?.attemptId||'',activeExam,client.owner);
 const[gateOpen,setGateOpen]=useState(false);
 useEffect(()=>{
  const sync=()=>setGateOpen(isFullscreenActive(document,window));sync();
  document.addEventListener('fullscreenchange',sync);window.addEventListener('resize',sync);
  return()=>{document.removeEventListener('fullscreenchange',sync);window.removeEventListener('resize',sync);};
 },[]);
 useEffect(()=>{
  if(attempt&&exam.stateEnvelope.cancelledAttemptId===attempt.attemptId)client.cancelExamAttempt(topicId,attempt.attemptId);
 },[client,topicId,attempt?.attemptId,exam.stateEnvelope.cancelledAttemptId]);
 const examState=exam.stateEnvelope.cancelledAttemptId===attempt?.attemptId&&exam.state.phase==='idle'?{...exam.state,phase:'dead' as const,action:'redo' as const}:exam.state;
 const gate=exam.examEnabled&&exam.stateEnvelope.fullscreen===true&&!gateOpen&&examState.phase==='idle';
 useEffect(()=>attachExamGuard({enabled:activeExam&&exam.examEnabled&&examState.phase==='idle'&&!gate&&!entry?.terminal,fullscreen:exam.stateEnvelope.fullscreen===true,onViolation:kind=>void exam.violate(kind)}),[activeExam,exam.examEnabled,examState.phase,gate,entry?.terminal,exam.stateEnvelope.fullscreen,exam.violate]);
 const questions=useMemo(()=>shuffleWithSeed(attempt?.questions||[],attempt?.seed||0),[attempt?.attemptId,attempt?.versionId,attempt?.seed]);
 useEffect(()=>{setPosition(0);setError('');},[attempt?.attemptId]);
 if(!entry||!attempt)return <QuizLoading/>;
 const q=questions[Math.min(position,questions.length-1)],job=state.jobs[attempt.attemptId],locked=client.locked(topicId),complete=validateStudentAnswers(attempt.questions,entry.answers).complete,answered=questions.filter(q=>inspectStudentAnswer(q,entry.answers[q.id])==='complete').length;
 const selected=(Array.isArray(entry.answers[q.id])?entry.answers[q.id]:[]) as number[],choices=quizOptions(q,attempt.seed);
 const hotDots=(Array.isArray(entry.answers[q.id])?entry.answers[q.id]:[]) as Dot[];
 const aiAllowed=!exam.examEnabled&&examState.phase==='idle'&&(attempt.aiEnabled===true||q.ai===true);
 function choose(value:number[]|Dot[]){client.answer(topicId,q.id,value as number[]);setError('');}
 async function send(retry=false){if(busy)return;if(!retry&&!await ask({message:'Em đã kiểm tra bài và muốn nộp bây giờ?',confirmLabel:'NỘP BÀI',cancelLabel:'QUAY LẠI BÀI LÀM'}))return;setBusy(true);setError('');try{if(retry)await client.flush();else await client.submit(topicId,machine);}catch(e){setError((e as Error).message);}finally{setBusy(false);}}
 function jump(index:number){setPosition(index);setOutline(false);}
 async function enterFullscreen(){try{await document.documentElement.requestFullscreen();setGateOpen(true);}catch{setGateOpen(false);}}
 async function redoExam(){try{await examClient.redo(topicId,client.owner);exam.dispatch({type:'reset'});onFresh();}catch(e){setError(e instanceof Error?e.message:'Chưa làm lại được bài thi.');}}
 const task=state.today?.day===attempt.day?state.today.tasks.find(task=>task.no===attempt.taskNo)?.items.find(item=>item.topicId===topicId):undefined;
 const latestTask=state.today?.day===attempt.day?state.today.tasks.at(-1):undefined;
 const allDone=!!latestTask?.items.length&&latestTask.items.every(item=>item.done>=item.times);
 const lastReview=state.today?.history.find(row=>row.topicId===topicId&&row.attemptId)?.attemptId;
 const header=<header className="study-topbar has-schedule"><div className="study-topbar-left"><button className="study-menu" aria-label="Mở mục lục" aria-expanded={outline} onClick={()=>setOutline(v=>!v)}><Menu size={24}/></button><strong>{attempt.topic.chude} - {attempt.topic.test}</strong></div><div className="study-topbar-schedule"><StudentScheduleBar attemptId={attempt.attemptId} startedAt={entry.startedAt} studentName={studentName} className={state.today?.className||state.today?.schedule?.className} paused={locked}/></div><div className="study-topbar-actions">{task&&<span className="study-mode">Đã đạt <b>{task.done}/{task.times}</b> lần (từ {attempt.threshold??task.thr} điểm)<span className="study-task-progress"><i style={{width:Math.min(100,task.done/task.times*100)+'%'}}/></span></span>}<span className="study-save" role="status">{job?.state==='sent'?'Đã nộp':client.syncingNow?'Đang đồng bộ…':entry.seq>entry.ack?(client.localSaveFailed?'Chưa lưu trên máy':'Đã giữ nháp trên máy'):'Tự động lưu'}</span><button className="study-blue-button"disabled={!lastReview||!onReview}onClick={()=>lastReview&&onReview?.(lastReview)}>Xem lại bài</button><button className="study-red-button" onClick={onClose}>Đóng bài</button></div></header>;
 if(job?.result){const bad=job.result.passed===false,title=bad?'Rất tiếc bạn đã không đạt!':job.result.score===1000?'Bạn quá xuất sắc!':job.result.passed===true?'Bạn làm rất tốt!':'Bạn đã hoàn thành bài làm!';return <div className="study-runner"><header className="reference-hero"><b>Bộ câu hỏi ôn luyện IC3/MOS</b></header><section className={'study-result reference-card '+(bad?'result-fail':'')}role="status"aria-label="Đã nộp bài thành công"><svg className="study-result-icon"viewBox="0 0 100 100"aria-hidden="true"><circle cx="50"cy="50"r="48"fill={bad?'#f06548':'#6cbf1e'}/>{bad?<path d="M32 32l36 36M68 32L32 68"stroke="white"strokeWidth="10"strokeLinecap="round"/>:<path d="M28 52l16 16 30-34"fill="none"stroke="white"strokeWidth="10"strokeLinecap="round"strokeLinejoin="round"/>}</svg><h1>{title}</h1><p className="study-result-label">Điểm</p><p className="study-score">{job.result.score}</p>{job.result.threshold!==null&&<p>Điểm yêu cầu: <b>{job.result.threshold}</b></p>}<p>{attempt.topic.chude} - {attempt.topic.test}</p>{task&&<p>Test này: đã đạt <b>{task.done}/{task.times}</b> lần</p>}<div><button className={bad?'study-red-button':'study-result-secondary'}onClick={onFresh}>Làm lại bài này</button><button className={bad?'study-result-secondary':'study-red-button'}onClick={onClose}>Chọn bài khác</button></div><div>{onReview&&<button className="study-blue-button"onClick={()=>onReview(attempt.attemptId)}>Xem lại bài làm</button>}</div>{allDone&&latestTask&&onReport&&<ResultTaskReport task={latestTask}onReport={onReport}error={reportError}/>}<p className="study-thanks">Cảm ơn bạn!</p></section></div>;}

 return <div className={'study-runner '+(outline?'outline-open':'')}>
  <ExamOverlay state={gate?{...examState,phase:'gate'}:examState}enabled={exam.examEnabled}serverNow={exam.stateEnvelope.now}fullscreenRequired={exam.stateEnvelope.fullscreen===true}gateOpen={gateOpen}onUnderstand={()=>exam.dispatch({type:'understood'})}onEnterFullscreen={()=>void enterFullscreen()}onRedo={()=>void redoExam()}onClose={onClose}onRefresh={()=>exam.refresh()}/>
  {header}<div className="study-body"><section className="study-question-panel">
   <div className="study-question-meta"><span>Câu hỏi {position+1}/{questions.length}</span><div className="study-question-meta-actions"><AiBox questionId={q.id} attemptId={attempt.attemptId} versionId={attempt.versionId} available={q.ai===true} allowed={aiAllowed} drawerContainer={rightRail}/><button type="button" className="study-bookmark-btn" aria-label="Đánh dấu câu này" aria-pressed={entry.flags.includes(q.id)} onClick={()=>client.flag(topicId,q.id)}><Bookmark size={22} fill={entry.flags.includes(q.id)?'#d9262c':'none'}/></button></div></div>
   {client.error&&<p className="study-notice" role="status">{client.error}</p>}{error&&<p role="alert" className="form-error">{error}</p>}
   <div className="study-question-content"><h1>{q.body}</h1>{q.image&&q.qtype!=='hot'&&<button className="study-image" onClick={()=>setZoom(q.image)}><PrivateQuizImage client={client}versionId={attempt.versionId}path={q.image}alt="Ảnh câu hỏi; nhấn để phóng to"className=""/></button>}
    <fieldset disabled={locked||busy}><legend className="study-sr-only">{q.body}</legend>{q.qtype==='hot'&&q.image?<QuestionHot client={client} versionId={attempt.versionId} image={q.image} dots={hotDots} disabled={locked||busy} onChange={dots=>choose(dots)}/>:q.qtype==='match'?<QuestionMatch rows={q.rows||[]} choices={choices} selected={selected} disabled={locked||busy} onChange={next=>choose(next)}/>:q.qtype==='grid'?<div className="study-grid-rows">{q.rows?.map(row=><div key={q.id+'/'+row.i}className="study-grid-row"><QuizSelect label={row.text} value={selected[row.i]??-1} options={choices} disabled={locked||busy}
 onChange={value=>{const next=q.rows!.map(r=>selected[r.i]??-1);next[row.i]=value;choose(next);}}/><span>{row.text}</span></div>)}</div>:<div className="study-choices">{choices.map(o=><label key={o.i} className={selected.includes(o.i)?'selected':''}><input type={q.qtype==='cb'?'checkbox':'radio'} name={q.id} checked={selected.includes(o.i)} onChange={()=>choose(q.qtype==='mc'?[o.i]:(selected.includes(o.i)?selected.filter(i=>i!==o.i):[...selected,o.i]).sort((a,b)=>a-b))}/><span>{o.text}{o.image&&<button type="button" className="study-image" aria-label={'Phóng to ảnh '+o.text} onClick={e=>{e.preventDefault();setZoom(o.image);}}><PrivateQuizImage client={client}versionId={attempt.versionId}path={o.image}alt={'Ảnh '+o.text}className=""/></button>}</span></label>)}</div>}</fieldset>
   </div>
   {job&&job.state!=='sent'&&<div className="study-job-status" role="status">{job.state==='pending'?<><p>Bài đang chờ gửi, chưa nộp thành công. Bài chỉ được nhận trong ngày, trước 00:00.</p><button className="study-blue-button" disabled={busy} onClick={()=>void send(true)}>Gửi lại</button></>:job.state==='auth'?<><p>Bài đang giữ trên máy. Em cần đăng nhập lại đúng tài khoản để gửi.</p><button className="study-blue-button" onClick={onReauthenticate}>Đăng nhập lại</button></>:(job.state==='expired'||job.state==='removed'||job.state==='cancelled')?<><p>{job.state==='cancelled'?'Bài làm đã bị hủy do vi phạm quy chế thi.':job.state==='removed'?'Lượt làm không còn trên hệ thống. Bản trên máy vẫn giữ để đối chiếu.':'Lượt này đã hết hạn. Bài chưa được nhận; dữ liệu vẫn giữ để đối chiếu.'}</p><button className="study-red-button" onClick={onFresh}>Bắt đầu lượt mới</button></>:<p role="alert">{job.error} Lựa chọn được giữ lại. Em kiểm tra bài và thử nộp lại.</p>}</div>}
   {entry.terminal&&!job&&<div className="study-job-status" role="status"><p>{entry.terminal==='cancelled'?'Bài làm đã bị hủy do vi phạm quy chế thi.':entry.terminal==='removed'?'Lượt làm không còn trên hệ thống. Bản trên máy vẫn giữ để đối chiếu.':entry.terminal==='expired'?'Lượt này đã hết hạn. Dữ liệu vẫn giữ trên máy để đối chiếu.':'Nháp trên máy khác với máy chủ. Đọc lại nháp máy chủ sẽ giữ riêng bản trên máy để đối chiếu.'}</p>{entry.terminal==='conflict'&&onReadServer&&<button className="study-blue-button" onClick={onReadServer}>Đọc nháp máy chủ</button>}<button className="study-red-button" onClick={onFresh}>Bắt đầu lượt mới</button></div>}
   <footer className="study-question-footer"><span>{complete&&!locked?<button className="study-red-button"disabled={busy}onClick={()=>void send()}>Nộp bài</button>:<>Đã trả lời {answered}/{questions.length} câu</>}</span><div><button className="study-blue-button" disabled={position===0} onClick={()=>jump(position-1)}><ChevronLeft size={16}/> PREV</button><button className="study-blue-button" disabled={position===questions.length-1} onClick={()=>jump(position+1)}>NEXT <ChevronRight size={16}/></button></div></footer>
  </section><div className="study-right-rail" ref={setRightRail}><aside className="study-outline" aria-label="Mục lục câu hỏi"><header><b>OUTLINE</b><button aria-label="Đóng mục lục" onClick={()=>setOutline(false)}><X size={20}/></button></header><ol>{questions.map((question,index)=>{const done=inspectStudentAnswer(question,entry.answers[question.id])==='complete';return <li key={question.id}><button aria-label={`Câu ${index+1}: ${question.body}${done?' — Đã trả lời':''}`} className={(index===position?'current ':'')+(done?'done ':'')+(entry.flags.includes(question.id)?'flagged':'')} aria-current={index===position?'step':undefined} onClick={()=>jump(index)}><span aria-hidden="true">{done?'✓':index+1}</span><p>{question.body}</p>{entry.flags.includes(question.id)&&<Bookmark size={13}/>}</button></li>;})}</ol></aside></div></div>
  {confirmation}
  {zoom&&<ImageZoom client={client}versionId={attempt.versionId}path={zoom}onClose={()=>setZoom(null)}/>}
 </div>;
}
