import {useEffect,useRef,useState} from 'react';
import {CalendarDays,Copy,Plus,Trash2,X} from 'lucide-react';
import {Button} from '../../components/ui/button';
import {apiFetch} from '../../lib/api';
import type {TeacherCatalog,TeacherTopic} from '../../../../../packages/shared/src/teacherCatalog';
import '../../components/roster-dialog.css';
import './assignments.css';

interface AssignmentItem{topicId:string;times:number;thr:number;chude:string;test:string}
interface AssignmentTask{no:number;items:AssignmentItem[]}
interface AssignmentResult{tasks:AssignmentTask[]}
interface CopyResult{copied:string[];needConfirm:string[];nothing:string[]}

function todayVN(){
 const date=new Date(Date.now()+7*60*60*1000);
 return date.toISOString().slice(0,10);
}

interface TaskDialogProps{
 open:boolean;
 catalog:TeacherCatalog;
 day:string;
 classId:string;
 task?:AssignmentTask;
 onClose:()=>void;
 onSaved:()=>void;
}

function TaskDialog({open,catalog,day,classId,task,onClose,onSaved}:TaskDialogProps){
 const dialog=useRef<HTMLDialogElement>(null);
 const [selectedClasses,setSelectedClasses]=useState<string[]>(task?[classId]:classId?[classId]:catalog.classes.length?[catalog.classes[0].id]:[]);
 const [topicId,setTopicId]=useState(task?.items[0]?.topicId||'');
 const [times,setTimes]=useState(task?.items[0]?.times||3);
 const [thr,setThr]=useState(task?.items[0]?.thr||900);
 const [busy,setBusy]=useState(false),[error,setError]=useState('');
 useEffect(()=>{if(open){if(typeof dialog.current?.showModal==='function')dialog.current.showModal();}else if(typeof dialog.current?.close==='function')dialog.current.close();},[open]);
 const currentClass=catalog.classes.find(c=>c.id===classId);
 const topics=catalog.topics.filter(topic=>topic.ready&&topic.questions>0&&(!currentClass||topic.grade===currentClass.grade));
 function close(){if(!busy)onClose();}
 function toggleGrade(){
  if(!currentClass)return;
  const same=catalog.classes.filter(c=>c.grade===currentClass.grade).map(c=>c.id);
  setSelectedClasses(selectedClasses.length===same.length?same.filter(id=>id!==classId):same);
 }
 async function submit(){
  if(!day||!selectedClasses.length||!topicId){setError('Chọn lớp và bộ đề trước khi lưu.');return;}
  setBusy(true);setError('');
  try{
   await apiFetch('/api/teacher/assignments',{method:'PUT',body:JSON.stringify({day,classIds:selectedClasses,no:task?.no??null,items:[{topicId,times,thr}]})});
   onSaved();onClose();
  }catch(e){setError(e instanceof Error?e.message:'Chưa lưu được nhiệm vụ.');}finally{setBusy(false);}
 }
 if(!open)return null;
 return <dialog ref={dialog} open={open} className="roster-dialog task-dialog" aria-labelledby="task-title" onCancel={e=>{e.preventDefault();close();}}>
  <div className="roster-dialog-header"><h2 id="task-title">{task?'Sửa nhiệm vụ':'Giao nhiệm vụ'}</h2><Button variant="ghost" size="sm" aria-label="Đóng giao bài" disabled={busy} onClick={close}><X size={19}/></Button></div>
  {error&&<p role="alert" className="form-error">{error}</p>}
  <div className="roster-form">
   <label>Lớp áp dụng<select aria-label="Lớp áp dụng" value="" onChange={()=>{}} disabled={busy}>
    <option value="">Chọn bằng danh sách lớp bên dưới</option>
   </select></label>
   <div className="task-class-list" aria-label="Danh sách lớp giao bài">
    {catalog.classes.map(c=><label key={c.id}><input type="checkbox" checked={selectedClasses.includes(c.id)} disabled={busy||Boolean(task)} onChange={e=>setSelectedClasses(e.target.checked?[...selectedClasses,c.id]:selectedClasses.filter(id=>id!==c.id))}/><span>{c.name}<small>Khối {c.grade}</small></span></label>)}
   </div>
   {!task&&<Button type="button" variant="outline" size="sm" onClick={toggleGrade}>Chọn cả khối</Button>}
   <label>Bộ đề<select aria-label="Bộ đề" value={topicId} disabled={busy||topics.length===0} onChange={e=>setTopicId(e.target.value)}><option value="">Chọn bộ đề sẵn sàng</option>{topics.map(topic=><option key={topic.id} value={topic.id}>{topic.subject} — {topic.title}</option>)}</select></label>
   {!topics.length&&<p className="roster-hint">Chưa có bộ đề sẵn sàng cùng khối. Mở bộ đề ở mục Bộ đề sau khi dữ liệu đủ câu hỏi và đáp án.</p>}
   <div className="task-number-grid">
    <label>Số lần<input aria-label="Số lần" type="number" min={1} max={20} value={times} disabled={busy} onChange={e=>setTimes(Number(e.target.value))}/></label>
    <label>Điểm đạt<input aria-label="Điểm đạt" type="number" min={0} max={1000} value={thr} disabled={busy} onChange={e=>setThr(Number(e.target.value))}/></label>
   </div>
   <Button disabled={busy||!topicId||!selectedClasses.length} onClick={()=>void submit()}>{busy?'Đang lưu…':task?'Lưu thay đổi':'Giao nhiệm vụ'}</Button>
  </div>
 </dialog>;
}

export default function AssignmentsPage({catalog}:{catalog:TeacherCatalog}){
 const [day,setDay]=useState(todayVN()),[classId,setClassId]=useState(catalog.classes[0]?.id||''),[tasks,setTasks]=useState<AssignmentTask[]>([]);
 const [loading,setLoading]=useState(true),[error,setError]=useState(''),[dialogOpen,setDialogOpen]=useState(false),[editTask,setEditTask]=useState<AssignmentTask|undefined>();
 const [copyConfirm,setCopyConfirm]=useState<CopyResult|null>(null);
 async function load(){
  setLoading(true);setError('');
  try{
   const result=await apiFetch<AssignmentResult>(`/api/teacher/assignments?day=${encodeURIComponent(day)}${classId?'&classId='+encodeURIComponent(classId):''}`);
   setTasks(result.tasks||[]);
  }catch(e){setError(e instanceof Error?e.message:'Chưa tải được nhiệm vụ.');}finally{setLoading(false);}
 }
 useEffect(()=>{void load();},[day,classId]);
 async function remove(task:AssignmentTask){
  if(!classId||!window.confirm(`Xóa nhiệm vụ bài học ${task.no}? Các nhiệm vụ sau giữ nguyên số.`))return;
  setError('');
  try{await apiFetch(`/api/teacher/assignments/${classId}/${day}/${task.no}`,{method:'DELETE'});await load();}catch(e){setError(e instanceof Error?e.message:'Chưa xóa được nhiệm vụ.');}
 }
 async function copy(confirm=false){
  if(!classId)return;
  setError('');
  try{
   const result=await apiFetch<CopyResult>('/api/teacher/assignments/copy',{method:'POST',body:JSON.stringify({toDay:day,classIds:[classId],confirm})});
   if(result.needConfirm.length&&!confirm){setCopyConfirm(result);return;}
   setCopyConfirm(null);await load();
  }catch(e){setError(e instanceof Error?e.message:'Chưa sao chép được nhiệm vụ.');}
 }
 return <div className="assignments-page">
  <div className="teacher-filters assignments-filters">
   <label><CalendarDays size={16}/><input aria-label="Ngày giao bài" type="date" value={day} onChange={e=>setDay(e.target.value)}/></label>
   <select aria-label="Lọc theo lớp giao bài" value={classId} onChange={e=>setClassId(e.target.value)}><option value="">Tất cả lớp</option>{catalog.classes.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select>
  </div>
  <div className="assignment-actions">
   <Button onClick={()=>{setEditTask(undefined);setDialogOpen(true);}} disabled={!classId}><Plus size={16}/>Giao nhiệm vụ</Button>
   <Button variant="outline" onClick={()=>void copy()} disabled={!classId}><Copy size={16}/>Sao chép từ ngày trước</Button>
  </div>
  {copyConfirm&&<div className="assignment-confirm" role="alert"><b>Ngày đã có nhiệm vụ.</b><span>Sao chép sẽ nối thêm nhiệm vụ vào ngày này.</span><div><Button size="sm" onClick={()=>void copy(true)}>Xác nhận sao chép</Button><Button size="sm" variant="outline" onClick={()=>setCopyConfirm(null)}>Hủy</Button></div></div>}
  {error&&<p role="alert" className="form-error">{error}</p>}
  {loading?<p role="status">Đang tải nhiệm vụ…</p>:tasks.length?<div className="assignment-list">{tasks.map(task=><article className="assignment-card" key={task.no}><div className="assignment-card-head"><div><span>NHIỆM VỤ BÀI HỌC</span><h2>{task.no}</h2></div><div className="roster-row-actions"><Button size="sm" variant="outline" onClick={()=>{setEditTask(task);setDialogOpen(true);}}>Sửa</Button><Button size="sm" variant="outline" onClick={()=>void remove(task)}><Trash2 size={14}/>Xóa</Button></div></div>{task.items.map(item=><div className="assignment-topic" key={item.topicId}><div><small>{item.chude}</small><b>{item.test}</b></div><span>{item.times} lần · đạt {item.thr}/1000</span></div>)}</article>)}</div>:<div className="assignment-empty"><CalendarDays size={28}/><h2>Chưa có nhiệm vụ</h2><p>Chọn “Giao nhiệm vụ” để tạo bài cho lớp trong ngày này.</p></div>}
  {dialogOpen&&<TaskDialog open={dialogOpen} catalog={catalog} day={day} classId={classId} task={editTask} onClose={()=>setDialogOpen(false)} onSaved={()=>void load()}/>}
 </div>;
}
