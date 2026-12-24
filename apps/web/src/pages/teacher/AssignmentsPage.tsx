import {useEffect,useRef,useState} from 'react';
import {CalendarDays,Copy,Plus,Trash2,X} from 'lucide-react';
import {Button} from '../../components/ui/button';
import {apiFetch,ApiError} from '../../lib/api';
import type {TeacherCatalog,TeacherTopic} from '../../../../../packages/shared/src/teacherCatalog';
import '../../components/roster-dialog.css';
import './assignments.css';

interface AssignmentItem{topicId:string;times:number;thr:number;chude:string;test:string}
interface AssignmentTask{no:number;classId?:string;className?:string;items:AssignmentItem[]}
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
 const [selectedClasses,setSelectedClasses]=useState<string[]>(task?[classId]:classId?[classId]:[]);
 const [items,setItems]=useState(()=>task?.items.map(item=>({topicId:item.topicId,times:item.times,thr:item.thr}))||[{topicId:'',times:3,thr:900}]);
 const [busy,setBusy]=useState(false),[error,setError]=useState(''),[uncertain,setUncertain]=useState(false);
 const pending=useRef<Record<string,unknown>|null>(null);
 useEffect(()=>{const node=dialog.current;if(open&&node){if(typeof node.showModal==='function'){if(!node.open)node.showModal();}else node.setAttribute('open','');}return()=>{if(node?.open){if(typeof node.close==='function')node.close();else node.removeAttribute('open');}};},[open]);
 const currentClass=catalog.classes.find(cls=>cls.id===classId),topics=catalog.topics.filter(topic=>topic.kind==='teacher'&&(topic.effectiveScope===undefined||topic.effectiveScope==='private')&&(!catalog.actorId||topic.ownerId===catalog.actorId)&&topic.ready&&topic.questions>0&&(!currentClass||topic.grade===currentClass.grade)),locked=busy||uncertain;
 function close(){if(busy)return;if(uncertain&&!window.confirm('Chưa xác nhận kết quả lưu. Đóng cửa sổ và tải lại danh sách để kiểm tra?'))return;onClose();}
 async function submit(){
  if(!day||!selectedClasses.length||items.some(item=>!item.topicId)){setError('Chọn lớp và bộ đề trước khi lưu.');return;}if(new Set(items.map(item=>item.topicId)).size!==items.length){setError('Mỗi bộ đề chỉ xuất hiện một lần trong nhiệm vụ.');return;}
  const payload=pending.current??{requestId:crypto.randomUUID(),day,classIds:[...selectedClasses].sort(),no:task?.no??null,items};pending.current=payload;setBusy(true);setError('');
  try{await apiFetch('/api/teacher/assignments',{method:'PUT',body:JSON.stringify(payload)});pending.current=null;setUncertain(false);onSaved();onClose();}catch(e){if(e instanceof ApiError&&e.status!==0&&e.status<500&&e.status!==429){pending.current=null;setUncertain(false);}else setUncertain(true);setError(e instanceof Error?e.message:'Chưa lưu được nhiệm vụ.');}finally{setBusy(false);}
 }
 if(!open)return null;
 return <dialog ref={dialog} className="roster-dialog task-dialog" aria-labelledby="task-title" onCancel={event=>{event.preventDefault();close();}}>
  <div className="roster-dialog-header"><h2 id="task-title">{task?'Sửa nhiệm vụ':'Giao nhiệm vụ'}</h2><Button variant="ghost" size="sm" aria-label="Đóng giao bài" disabled={busy} onClick={close}><X size={19}/></Button></div>
  {error&&<p role="alert" className="form-error">{error}</p>}
  <div className="roster-form"><div className="task-class-list" aria-label="Danh sách lớp giao bài">{catalog.classes.map(cls=><label key={cls.id}><input type="checkbox" checked={selectedClasses.includes(cls.id)} disabled={locked||Boolean(task)} onChange={event=>setSelectedClasses(event.target.checked?[...selectedClasses,cls.id]:selectedClasses.filter(id=>id!==cls.id))}/><span>{cls.name}<small>Khối {cls.grade}</small></span></label>)}</div>
  {!task&&<Button type="button" variant="outline" size="sm" disabled={locked} onClick={()=>setSelectedClasses(catalog.classes.filter(cls=>cls.grade===currentClass?.grade).map(cls=>cls.id))}>Chọn cả khối</Button>}
  {items.map((item,index)=><fieldset key={index} disabled={locked}><legend>Bài {index+1}</legend><label>Bộ đề<select aria-label={items.length===1?'Bộ đề':`Bộ đề ${index+1}`} value={item.topicId} onChange={event=>setItems(values=>values.map((value,i)=>i===index?{...value,topicId:event.target.value}:value))}><option value="">Chọn bộ đề sẵn sàng</option>{topics.map(topic=><option key={topic.id} value={topic.id}>{topic.subject} — {topic.title}</option>)}</select></label><div className="task-number-grid"><label>Số lần<input aria-label={items.length===1?'Số lần':`Số lần ${index+1}`} type="number" min={1} max={20} value={item.times} onChange={event=>setItems(values=>values.map((value,i)=>i===index?{...value,times:Number(event.target.value)}:value))}/></label><label>Điểm đạt<input aria-label={items.length===1?'Điểm đạt':`Điểm đạt ${index+1}`} type="number" min={0} max={1000} value={item.thr} onChange={event=>setItems(values=>values.map((value,i)=>i===index?{...value,thr:Number(event.target.value)}:value))}/></label></div>{items.length>1&&<Button type="button" variant="ghost" size="sm" onClick={()=>setItems(values=>values.filter((_,i)=>i!==index))}>Bỏ bộ đề {index+1}</Button>}</fieldset>)}
  {!topics.length&&<p className="roster-hint">Chưa có bộ đề sẵn sàng cùng khối. Mở bộ đề ở mục Bộ đề sau khi dữ liệu đủ câu hỏi và đáp án.</p>}
  <Button type="button" variant="outline" disabled={locked||items.length>=50} onClick={()=>setItems(values=>[...values,{topicId:'',times:3,thr:900}])}>Thêm bộ đề</Button>
  <Button disabled={busy||items.some(item=>!item.topicId)||!selectedClasses.length} onClick={()=>void submit()}>{busy?'Đang lưu…':uncertain?'Thử lại':task?'Lưu thay đổi':'Giao nhiệm vụ'}</Button></div>
 </dialog>;
}
export default function AssignmentsPage({catalog}:{catalog:TeacherCatalog}){
 const [day,setDay]=useState(todayVN()),[classId,setClassId]=useState(catalog.classes[0]?.id||''),[tasks,setTasks]=useState<AssignmentTask[]>([]);
 const [loading,setLoading]=useState(true),[error,setError]=useState(''),[dialogOpen,setDialogOpen]=useState(false),[editTask,setEditTask]=useState<AssignmentTask|undefined>();
 const copyRequest=useRef<{signature:string;id:string}|null>(null);const loadVersion=useRef(0);
 const [copyConfirm,setCopyConfirm]=useState<CopyResult|null>(null);
 async function load(){
  const version=++loadVersion.current;setLoading(true);setError('');
  try{
   const result=await apiFetch<AssignmentResult>(`/api/teacher/assignments?day=${encodeURIComponent(day)}${classId?'&classId='+encodeURIComponent(classId):''}`);
   if(version===loadVersion.current)setTasks(result.tasks||[]);
  }catch(e){setError(e instanceof Error?e.message:'Chưa tải được nhiệm vụ.');}finally{if(version===loadVersion.current)setLoading(false);}
 }
 useEffect(()=>{setCopyConfirm(null);setTasks([]);void load();return()=>{loadVersion.current++;};},[day,classId]);
 async function remove(task:AssignmentTask){
  const targetClass=task.classId||classId;
  if(!targetClass||!window.confirm(`Xóa nhiệm vụ bài học ${task.no}? Các nhiệm vụ sau giữ nguyên số.`))return;
  setError('');
  try{await apiFetch(`/api/teacher/assignments/${targetClass}/${day}/${task.no}`,{method:'DELETE'});await load();}catch(e){setError(e instanceof Error?e.message:'Chưa xóa được nhiệm vụ.');}
 }
 async function copy(confirm=false){
  if(!classId)return;
  setError('');
  try{
   const result=await apiFetch<CopyResult>('/api/teacher/assignments/copy',{method:'POST',body:JSON.stringify((()=>{const payload={toDay:day,classIds:[classId],confirm},signature=JSON.stringify(payload);if(copyRequest.current?.signature!==signature)copyRequest.current={signature,id:crypto.randomUUID()};return {...payload,requestId:copyRequest.current.id};})())});
   if(result.needConfirm.length&&!confirm){setCopyConfirm(result);return;}
   copyRequest.current=null;setCopyConfirm(null);await load();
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
  {loading?<p role="status">Đang tải nhiệm vụ…</p>:tasks.length?<div className="assignment-list">{tasks.map(task=><article className="assignment-card" key={(task.classId||classId)+'/'+task.no}><div className="assignment-card-head"><div><span>NHIỆM VỤ BÀI HỌC</span><h2>{task.no}</h2><small>{task.className}</small></div><div className="roster-row-actions"><Button size="sm" variant="outline" onClick={()=>{setEditTask(task);setDialogOpen(true);}}>Sửa</Button><Button size="sm" variant="outline" onClick={()=>void remove(task)}><Trash2 size={14}/>Xóa</Button></div></div>{task.items.map(item=><div className="assignment-topic" key={item.topicId}><div><small>{item.chude}</small><b>{item.test}</b></div><span>{item.times} lần · đạt {item.thr}/1000</span></div>)}</article>)}</div>:<div className="assignment-empty"><CalendarDays size={28}/><h2>Chưa có nhiệm vụ</h2><p>Chọn “Giao nhiệm vụ” để tạo bài cho lớp trong ngày này.</p></div>}
  {dialogOpen&&<TaskDialog open={dialogOpen} catalog={catalog} day={day} classId={editTask?.classId||classId} task={editTask} onClose={()=>setDialogOpen(false)} onSaved={()=>void load()}/>}
 </div>;
}
