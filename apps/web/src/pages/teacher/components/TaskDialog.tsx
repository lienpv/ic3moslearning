import {useEffect,useMemo,useRef,useState} from 'react';
import {Plus,Trash2,X} from 'lucide-react';
import {Button} from '../../../components/ui/button';
import {apiFetch,ApiError} from '../../../lib/api';
import type {TeacherCatalog} from '../../../../../../packages/shared/src/teacherCatalog';

export interface AssignmentItem{
 topicId:string;
 times:number;
 thr:number;
 chude:string;
 test:string;
}

export interface AssignmentTask{
 no:number;
 classId?:string;
 className?:string;
 items:AssignmentItem[];
}

export interface TaskDialogProps{
 open:boolean;
 catalog:TeacherCatalog;
 day:string;
 classId:string;
 task?:AssignmentTask;
 onClose:()=>void;
 onSaved:()=>void;
}

const PRESETS=[
 {label:'3 lần · 900đ',times:3,thr:900},
 {label:'2 lần · 800đ',times:2,thr:800},
 {label:'1 lần · 0đ',times:1,thr:0},
] as const;

function formatDayVN(day:string){
 const match=/^(\d{4})-(\d{2})-(\d{2})$/.exec(day);
 return match?`${match[3]}/${match[2]}/${match[1]}`:day;
}

export default function TaskDialog({open,catalog,day,classId,task,onClose,onSaved}:TaskDialogProps){
 const dialog=useRef<HTMLDialogElement>(null);
 const grades=useMemo(
  ()=>Array.from(new Set(catalog.classes.map(cls=>cls.grade))).sort((a,b)=>a-b),
  [catalog.classes],
 );

 const [activeGrade,setActiveGrade]=useState<number|null>(()=>{
  const cls=catalog.classes.find(item=>item.id===classId);
  return cls?cls.grade:(grades[0]??null);
 });

 const [selectedClasses,setSelectedClasses]=useState<string[]>(()=>{
  if(task)return classId?[classId]:[];
  if(classId)return [classId];
  const initialGrade=grades[0]??null;
  const first=catalog.classes.find(cls=>initialGrade===null||cls.grade===initialGrade);
  return first?[first.id]:[];
 });

 const [items,setItems]=useState(()=>
  task?.items.map(item=>({topicId:item.topicId,times:item.times,thr:item.thr}))||[
   {topicId:'',times:3,thr:900},
  ],
 );
 const [subjectFilter,setSubjectFilter]=useState('');
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState('');
 const [uncertain,setUncertain]=useState(false);
 const pending=useRef<Record<string,unknown>|null>(null);

 useEffect(()=>{
  const node=dialog.current;
  if(open&&node){
   if(typeof node.showModal==='function'){
    if(!node.open)node.showModal();
   }else node.setAttribute('open','');
  }
  return()=>{
   if(node?.open){
    if(typeof node.close==='function')node.close();
    else node.removeAttribute('open');
   }
  };
 },[open]);

 const gradeClasses=useMemo(
  ()=>catalog.classes.filter(cls=>activeGrade===null||cls.grade===activeGrade),
  [catalog.classes,activeGrade],
 );

 const topics=useMemo(
  ()=>catalog.topics.filter(
   topic=>
    topic.kind==='teacher'&&
    (topic.effectiveScope===undefined||topic.effectiveScope==='private')&&
    (!catalog.actorId||topic.ownerId===catalog.actorId)&&
    topic.ready&&
    topic.questions>0&&
    (activeGrade===null||topic.grade===activeGrade),
  ),
  [catalog.topics,catalog.actorId,activeGrade],
 );

 const subjects=useMemo(
  ()=>Array.from(new Set(topics.map(t=>t.subject).filter(Boolean))),
  [topics],
 );

 const locked=busy||uncertain;
 const validTopicCount=items.filter(item=>Boolean(item.topicId)).length;
 const taskClass=catalog.classes.find(cls=>cls.id===classId);

 function switchGrade(nextGrade:number){
  if(locked||task||nextGrade===activeGrade)return;
  setActiveGrade(nextGrade);
  const nextClasses=catalog.classes.filter(cls=>cls.grade===nextGrade);
  setSelectedClasses(nextClasses[0]?[nextClasses[0].id]:[]);
  setSubjectFilter('');
  const validTopicIds=new Set(
   catalog.topics.filter(t=>t.grade===nextGrade).map(t=>t.id),
  );
  setItems(values=>values.map(item=>item.topicId&&!validTopicIds.has(item.topicId)?{...item,topicId:''}:item));
 }

 function toggleClass(id:string,checked:boolean){
  setSelectedClasses(current=>checked?(current.includes(id)?current:[...current,id]):current.filter(item=>item!==id));
 }

 function addRow(){
  setItems(values=>{
   const last=values[values.length-1];
   return [...values,{topicId:'',times:last?.times??3,thr:last?.thr??900}];
  });
 }

 function applyPreset(times:number,thr:number){
  if(locked)return;
  setItems(values=>values.map(item=>({...item,times,thr})));
 }

 function close(){
  if(busy)return;
  if(uncertain&&!window.confirm('Chưa xác nhận kết quả lưu. Đóng cửa sổ và tải lại danh sách để kiểm tra?'))return;
  onClose();
 }

 async function submit(){
  if(!day||!selectedClasses.length||items.some(item=>!item.topicId)){
   setError('Chọn lớp và bộ đề trước khi lưu.');
   return;
  }
  if(new Set(items.map(item=>item.topicId)).size!==items.length){
   setError('Mỗi bộ đề chỉ xuất hiện một lần trong nhiệm vụ.');
   return;
  }
  const payload=pending.current??{
   requestId:crypto.randomUUID(),
   day,
   classIds:[...selectedClasses].sort(),
   no:task?.no??null,
   items,
  };
  pending.current=payload;
  setBusy(true);
  setError('');
  try{
   await apiFetch('/api/teacher/assignments',{method:'PUT',body:JSON.stringify(payload)});
   pending.current=null;
   setUncertain(false);
   onSaved();
   onClose();
  }catch(e){
   if(e instanceof ApiError&&e.status!==0&&e.status<500&&e.status!==429){
    pending.current=null;
    setUncertain(false);
   }else setUncertain(true);
   setError(e instanceof Error?e.message:'Chưa lưu được nhiệm vụ.');
  }finally{
   setBusy(false);
  }
 }

 if(!open)return null;

 return (
  <dialog
   ref={dialog}
   className="roster-dialog task-dialog"
   aria-labelledby="task-title"
   onCancel={event=>{event.preventDefault();close();}}
  >
   <header className="task-dialog-head">
    <div className="task-dialog-title-group">
     <h2 id="task-title">{task?'Sửa nhiệm vụ':'Giao nhiệm vụ'}</h2>
     <div className="task-meta-chips">
      <span>Ngày {formatDayVN(day)}</span>
      {activeGrade!==null&&<span>Khối {activeGrade}</span>}
      {task&&<span>Bài học #{task.no}</span>}
     </div>
    </div>
    <Button variant="ghost" size="sm" aria-label="Đóng giao bài" disabled={busy} onClick={close}>
     <X size={19}/>
    </Button>
   </header>

   <div className="task-dialog-body">
    {error&&<p role="alert" className="form-error task-error">{error}</p>}

    <section className="task-section" aria-label="Lớp áp dụng">
     <div className="task-section-head">
      <div className="task-section-title">
       <span>Lớp áp dụng</span>
       <b>{selectedClasses.length}</b>
      </div>

      {!task&&(
       <div className="task-section-tools">
        {grades.length>1&&(
         <div className="task-grade-tabs" role="tablist" aria-label="Chọn khối">
          {grades.map(g=>(
           <button
            key={g}
            type="button"
            role="tab"
            aria-selected={activeGrade===g}
            disabled={locked}
            className={'task-grade-tab'+(activeGrade===g?' is-active':'')}
            onClick={()=>switchGrade(g)}
           >
            Khối {g}
           </button>
          ))}
         </div>
        )}
        {gradeClasses.length>1&&(
         <>
          <button
           type="button"
           className="task-text-btn"
           disabled={locked||selectedClasses.length===gradeClasses.length}
           onClick={()=>setSelectedClasses(gradeClasses.map(cls=>cls.id))}
          >
           Chọn cả khối
          </button>
          {selectedClasses.length>1&&(
           <button
            type="button"
            className="task-text-btn is-muted"
            disabled={locked}
            onClick={()=>setSelectedClasses([])}
           >
            Bỏ chọn
           </button>
          )}
         </>
        )}
       </div>
      )}
     </div>

     <div className="task-class-pills" aria-label="Danh sách lớp giao bài">
      {task?(
       <label className="task-class-pill is-selected is-locked">
        <input type="checkbox" checked disabled/>
        <span>{task.className||taskClass?.name||classId}</span>
       </label>
      ):gradeClasses.map(cls=>{
       const checked=selectedClasses.includes(cls.id);
       return (
        <label key={cls.id} className={'task-class-pill'+(checked?' is-selected':'')}>
         <input
          type="checkbox"
          checked={checked}
          disabled={locked}
          onChange={event=>toggleClass(cls.id,event.target.checked)}
         />
         <span>{cls.name}</span>
        </label>
       );
      })}
     </div>
    </section>

    <section className="task-section" aria-label="Bộ đề giao">
     <div className="task-section-head">
      <div className="task-section-title">
       <span>Bộ đề giao</span>
       <b>{items.length}</b>
      </div>
      {subjects.length>1&&(
       <select
        className="task-subject-filter"
        aria-label="Lọc theo chủ đề"
        value={subjectFilter}
        disabled={locked}
        onChange={e=>setSubjectFilter(e.target.value)}
       >
        <option value="">Tất cả chủ đề</option>
        {subjects.map(subject=><option key={subject} value={subject}>{subject}</option>)}
       </select>
      )}
     </div>

     <div className="task-items-table">
      <div className="task-items-head" aria-hidden="true">
       <span>#</span>
       <span>Bộ đề</span>
       <span>Số lần</span>
       <span>Điểm đạt</span>
       <span/>
      </div>

      {items.map((item,index)=>{
       const otherSelected=new Set(items.filter((_,i)=>i!==index).map(row=>row.topicId).filter(Boolean));
       const rowTopics=topics.filter(t=>!subjectFilter||t.subject===subjectFilter||t.id===item.topicId);
       return (
        <div className="task-item-row" key={index}>
         <span className="task-item-index">{index+1}</span>
         <select
          className="task-item-select"
          aria-label={items.length===1?'Bộ đề':`Bộ đề ${index+1}`}
          value={item.topicId}
          disabled={locked}
          onChange={event=>setItems(values=>values.map((value,i)=>i===index?{...value,topicId:event.target.value}:value))}
         >
          <option value="">Chọn bộ đề sẵn sàng</option>
          {rowTopics.map(topic=>(
           <option key={topic.id} value={topic.id} disabled={otherSelected.has(topic.id)}>
            {topic.subject} — {topic.title}
           </option>
          ))}
         </select>
         <input
          className="task-item-num"
          aria-label={items.length===1?'Số lần':`Số lần ${index+1}`}
          type="number"
          min={1}
          max={20}
          disabled={locked}
          value={item.times}
          onChange={event=>setItems(values=>values.map((value,i)=>i===index?{...value,times:Number(event.target.value)}:value))}
         />
         <input
          className="task-item-num"
          aria-label={items.length===1?'Điểm đạt':`Điểm đạt ${index+1}`}
          type="number"
          min={0}
          max={1000}
          disabled={locked}
          value={item.thr}
          onChange={event=>setItems(values=>values.map((value,i)=>i===index?{...value,thr:Number(event.target.value)}:value))}
         />
         {items.length>1?(
          <Button
           type="button"
           variant="ghost"
           size="sm"
           className="task-item-remove"
           aria-label={`Bỏ bộ đề ${index+1}`}
           disabled={locked}
           onClick={()=>setItems(values=>values.filter((_,i)=>i!==index))}
          >
           <Trash2 size={15}/>
          </Button>
         ):<span className="task-item-spacer" aria-hidden="true"/>}
        </div>
       );
      })}
     </div>

     {!topics.length&&(
      <p className="task-empty-hint">
       Chưa có bộ đề sẵn sàng{activeGrade!==null?` cho Khối ${activeGrade}`:''}. Hãy mở bộ đề ở mục <b>Bộ đề</b> sau khi đủ câu hỏi và đáp án.
      </p>
     )}

     <div className="task-items-bar">
      <Button type="button" variant="outline" size="sm" disabled={locked||items.length>=50} onClick={addRow}>
       <Plus size={15}/>Thêm bộ đề
      </Button>
      <div className="task-presets">
       <span>Áp dụng nhanh:</span>
       {PRESETS.map(preset=>(
        <button
         key={preset.label}
         type="button"
         className="task-preset-btn"
         disabled={locked}
         onClick={()=>applyPreset(preset.times,preset.thr)}
        >
         {preset.label}
        </button>
       ))}
      </div>
     </div>
    </section>
   </div>

   <footer className="task-dialog-foot">
    <span className="task-dialog-summary">
     {validTopicCount}/{items.length} bộ đề · {selectedClasses.length} lớp
    </span>
    <div className="task-dialog-actions">
     <Button type="button" variant="outline" disabled={busy} onClick={close}>Hủy</Button>
     <Button
      disabled={busy||items.some(item=>!item.topicId)||!selectedClasses.length}
      onClick={()=>void submit()}
     >
      {busy?'Đang lưu…':uncertain?'Thử lại':task?'Lưu thay đổi':'Giao nhiệm vụ'}
     </Button>
    </div>
   </footer>
  </dialog>
 );
}
