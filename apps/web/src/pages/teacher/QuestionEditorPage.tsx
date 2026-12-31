import {useCallback,useEffect,useMemo,useRef,useState,type DragEvent} from 'react';
import {NavLink,useLocation,useNavigate} from 'react-router-dom';
import {ArrowUp,ArrowDown,Plus,RefreshCw,Copy,Trash2,Pencil,Eye,GripVertical,Check,Download,ArrowLeft,Library,X} from 'lucide-react';
import type{TeacherTopic}from'../../../../../packages/shared/src/teacherCatalog';
import type{QuestionDraft,QuestionContext,TeacherQuestion,TeacherQuestionRow}from'../../lib/teacherContentClient';
import{contentPath,loadQuestionContext,questionTypeLabel}from'../../lib/teacherContentClient';
import{apiFetch,ApiError}from'../../lib/api';
import{isValidHotRegion}from'../../../../../packages/shared/src';
import{Button}from'../../components/ui/button';
import{TopicAvailabilityAction}from'../../components/TopicAvailabilityAction';
import{QUESTION_TYPE_META,QUESTION_TYPE_ORDER,deselectType,summarizeByType,toggleTypeSelection}from'../../lib/questionPicker';
import FormsImportDialog from'../../components/FormsImportDialog';
import BankQuestionPickerDialog from'./components/BankQuestionPickerDialog';
import QuestionForm from'./components/QuestionForm';
import TeacherImagePreview from'./components/TeacherImagePreview';
import EditorDialog,{useEditorConfirm}from'./components/EditorDialog';
import './teacher-content.css';

interface Props{topic:TeacherTopic;onChanged:()=>void}
interface OrderJob{ids:string[];requestId:string;version:number}
const unknownWrite=(error:unknown)=>!(error instanceof ApiError)||error.status===0||error.status>=500||error.status===429;
const formatPoints=(value:number)=>Number.isInteger(value)?String(value):value.toFixed(2).replace(/\.?0+$/,'');

export default function QuestionEditorPage({topic,onChanged}:Props){
 const {ask,confirmation}=useEditorConfirm();
 const navigate=useNavigate();
 const location=useLocation();
 const [context,setContext]=useState<(QuestionContext&{topicId:string})|null>(null);
 const [loading,setLoading]=useState(true),[error,setError]=useState(''),[busy,setBusy]=useState(false),[notice,setNotice]=useState('');
 const [editing,setEditing]=useState<{question:TeacherQuestion|null;version:number}|null>(null);
 const [removing,setRemoving]=useState<TeacherQuestionRow|null>(null),[deleteError,setDeleteError]=useState('');
 const [orderJob,setOrderJob]=useState<OrderJob|null>(null);
 const [formsOpen,setFormsOpen]=useState(false);
 const [bankPickerOpen,setBankPickerOpen]=useState(false);
 const [selectedIds,setSelectedIds]=useState<Set<string>>(()=>new Set());
 const [bulkDeleteOpen,setBulkDeleteOpen]=useState(false),[bulkDeleteError,setBulkDeleteError]=useState('');
 const [draggingId,setDraggingId]=useState<string|null>(null),[dragOverId,setDragOverId]=useState<string|null>(null);
 const request=useRef(0),currentTopic=useRef(topic.id),deleteJob=useRef<{requestId:string;version:number}|null>(null),bulkDeleteJob=useRef<{requestId:string;version:number;ids:string[]}|null>(null),mounted=useRef(true);
 const editorDirty=useRef(false),newCardRef=useRef<HTMLDivElement>(null),topRef=useRef<HTMLElement>(null);
 currentTopic.current=topic.id;

 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;request.current++;};},[]);
 const load=useCallback(async()=>{
  const version=++request.current;setLoading(true);setError('');
  try{
   const value=await loadQuestionContext(topic.id);
   if(mounted.current&&version===request.current&&currentTopic.current===topic.id){setContext({...value,topicId:topic.id});return true;}
  }catch(e){if(mounted.current&&version===request.current)setError((e as Error).message);}
  finally{if(mounted.current&&version===request.current)setLoading(false);}
  return false;
 },[topic.id]);

 useEffect(()=>{
  setEditing(null);setRemoving(null);setOrderJob(null);setFormsOpen(false);setBankPickerOpen(false);setBulkDeleteOpen(false);setBulkDeleteError('');setSelectedIds(new Set());setNotice('');
  deleteJob.current=null;bulkDeleteJob.current=null;editorDirty.current=false;
  void load();
  return()=>{request.current++;};
 },[load]);

 useEffect(()=>{
  if(editing&&editing.question===null)newCardRef.current?.scrollIntoView?.({behavior:'smooth',block:'center'});
 },[editing]);

 const data=context?.topicId===topic.id?context:null,questions=data?.questions||[];
 const readOnly=topic.canEdit===false||(topic.canEdit===undefined&&topic.kind==='shared');
 const locked=busy||!!orderJob;
 const totalPoints=questions.reduce((sum,q)=>sum+(Number.isFinite(q.points)?q.points:0),0);

 useEffect(()=>{
  if(!data||readOnly)return;
  const params=new URLSearchParams(location.search);
  if(params.get('chon-cau-hoi')==='1'){
   setBankPickerOpen(true);
   navigate(location.pathname,{replace:true});
  }
 },[data,readOnly,location.search,location.pathname,navigate]);

 useEffect(()=>{
  if(!data)return;
  const valid=new Set(data.questions.map(q=>q.id));
  setSelectedIds(prev=>{
   if(prev.size===0)return prev;
   let changed=false;
   const next=new Set<string>();
   for(const id of prev){if(valid.has(id))next.add(id);else changed=true;}
   return changed?next:prev;
  });
 },[data]);

 const selectedQuestions=useMemo(()=>questions.filter(q=>selectedIds.has(q.id)),[questions,selectedIds]);
 const selectedSummary=useMemo(()=>summarizeByType(selectedQuestions),[selectedQuestions]);
 const typeStats=useMemo(()=>QUESTION_TYPE_ORDER.map(qtype=>{
  const ofType=questions.filter(q=>q.qtype===qtype);
  const selectedCount=ofType.filter(q=>selectedIds.has(q.id)).length;
  return{qtype,label:QUESTION_TYPE_META[qtype].label,total:ofType.length,selectedCount,allSelected:ofType.length>0&&selectedCount===ofType.length};
 }).filter(stat=>stat.total>0),[questions,selectedIds]);
 const selectableMeta=useMemo(()=>questions.map(q=>({id:q.id,qtype:q.qtype,selectable:true,duplicate:false})),[questions]);

 async function openBankPicker(){
  if(readOnly||!data||locked)return;
  if(editing&&editorDirty.current&&!await ask('Bạn có thay đổi chưa lưu ở câu hỏi đang mở. Mở bảng lấy câu hỏi và bỏ thay đổi?','Mở bảng chọn'))return;
  if(editing){editorDirty.current=false;setEditing(null);}
  setNotice('');
  setBankPickerOpen(true);
 }

 async function openBulkDelete(){
  if(readOnly||!data||locked||selectedQuestions.length===0)return;
  if(editing&&editorDirty.current&&!await ask('Bạn có thay đổi chưa lưu ở câu hỏi đang mở. Tiếp tục xóa các câu đã chọn?','Tiếp tục'))return;
  bulkDeleteJob.current=null;
  setBulkDeleteError('');
  setBulkDeleteOpen(true);
 }

 async function confirmBulkDelete(){
  if(!data||readOnly||busy||selectedQuestions.length===0)return;
  const id=topic.id;
  const job=bulkDeleteJob.current??{requestId:crypto.randomUUID(),version:data.version,ids:selectedQuestions.map(q=>q.id)};
  bulkDeleteJob.current=job;
  setBusy(true);setBulkDeleteError('');
  try{
   const result=await apiFetch<{version:number;deleted:number}>(contentPath(id)+'/questions/bulk-delete',{method:'POST',body:JSON.stringify({requestId:job.requestId,version:job.version,ids:job.ids})});
   if(!mounted.current||currentTopic.current!==id)return;
   bulkDeleteJob.current=null;setBulkDeleteOpen(false);
   if(editing?.question&&job.ids.includes(editing.question.id)){editorDirty.current=false;setEditing(null);}
   setSelectedIds(new Set());
   setNotice(`Đã xóa ${result.deleted??job.ids.length} câu hỏi khỏi bộ đề.`);
   onChanged();await load();
  }catch(e){
   if(mounted.current&&currentTopic.current===id){setBulkDeleteError((e as Error).message);if(!unknownWrite(e))bulkDeleteJob.current=null;}
  }finally{if(mounted.current&&currentTopic.current===id)setBusy(false);}
 }

 async function closeBulkDelete(){
  if(busy)return;
  if(bulkDeleteJob.current&&!await ask('Chưa xác nhận kết quả xóa hàng loạt. Đóng và tải lại danh sách để kiểm tra?'))return;
  const refresh=!!bulkDeleteJob.current;setBulkDeleteOpen(false);bulkDeleteJob.current=null;if(refresh)await load();
 }

 async function openEditor(question:TeacherQuestion|null){
  if(!data||locked)return;
  if(editing&&editing.question?.id===question?.id)return;
  if(editing&&editorDirty.current&&!await ask('Bạn có thay đổi chưa lưu ở câu hỏi đang mở. Chuyển sang câu hỏi khác và bỏ thay đổi?','Chuyển câu hỏi'))return;
  editorDirty.current=false;
  setEditing({question,version:data.version});
 }

 async function save(input:QuestionDraft,requestId:string){
  if(readOnly||!editing)throw Error('Bộ đề này chỉ được xem.');
  const id=topic.id,question=editing.question;setBusy(true);
  try{
   await apiFetch(question?'/api/teacher/questions/'+encodeURIComponent(question.id):contentPath(id)+'/questions',{method:question?'PUT':'POST',body:JSON.stringify({...input,requestId,version:editing.version})});
   if(!mounted.current||currentTopic.current!==id)return;
   editorDirty.current=false;setEditing(null);onChanged();await load();
  }finally{if(mounted.current&&currentTopic.current===id)setBusy(false);}
 }

 async function duplicate(question:TeacherQuestion){
  if(readOnly||!data||locked)return;
  if(editing&&editorDirty.current&&!await ask('Bạn có thay đổi chưa lưu ở câu hỏi đang mở. Vẫn nhân bản câu hỏi này?','Nhân bản'))return;
  const id=topic.id;
  const draft:QuestionDraft={
   qtype:question.qtype,required:question.required,body:question.body,image:question.image,
   options:question.options.map(option=>({...option})),
   rows:question.rows?question.rows.map(row=>({...row})):null,
   answer:Array.isArray(question.answer)?[...question.answer]:{...question.answer},points:question.points
  };
  setBusy(true);setError('');
  try{
   await apiFetch(contentPath(id)+'/questions',{method:'POST',body:JSON.stringify({...draft,requestId:crypto.randomUUID(),version:data.version})});
   if(!mounted.current||currentTopic.current!==id)return;
   editorDirty.current=false;setEditing(null);onChanged();await load();
  }catch(e){
   if(mounted.current&&currentTopic.current===id)setError((e as Error).message);
  }finally{if(mounted.current&&currentTopic.current===id)setBusy(false);}
 }

 async function order(job:OrderJob){
  if(readOnly||busy)return;
  const id=topic.id;setBusy(true);setError('');setOrderJob(job);
  try{
   await apiFetch(contentPath(id)+'/questions/order',{method:'PUT',body:JSON.stringify(job)});
   if(!mounted.current||currentTopic.current!==id)return;
   setOrderJob(null);onChanged();await load();
  }catch(e){
   if(mounted.current&&currentTopic.current===id){setError((e as Error).message);if(!unknownWrite(e))setOrderJob(null);}
  }finally{if(mounted.current&&currentTopic.current===id)setBusy(false);}
 }

 function move(index:number,delta:number){
  if(!data||locked||readOnly)return;
  const ids=questions.map(question=>question.id),to=index+delta;
  if(to<0||to>=ids.length)return;
  [ids[index],ids[to]]=[ids[to],ids[index]];
  void order({ids,requestId:crypto.randomUUID(),version:data.version});
 }

 function handleDrop(event:DragEvent<HTMLLIElement>,targetId:string){
  event.preventDefault();
  const sourceId=draggingId;
  setDraggingId(null);setDragOverId(null);
  if(!data||locked||readOnly||editing||!sourceId||sourceId===targetId)return;
  const ids=questions.map(q=>q.id);
  const from=ids.indexOf(sourceId),to=ids.indexOf(targetId);
  if(from<0||to<0||from===to)return;
  const [moved]=ids.splice(from,1);ids.splice(to,0,moved);
  void order({ids,requestId:crypto.randomUUID(),version:data.version});
 }

 async function remove(){
  if(!removing||!data||readOnly||busy)return;
  const id=topic.id;deleteJob.current??={requestId:crypto.randomUUID(),version:data.version};
  setBusy(true);setDeleteError('');
  try{
   await apiFetch('/api/teacher/questions/'+encodeURIComponent(removing.id),{method:'DELETE',body:JSON.stringify(deleteJob.current)});
   if(!mounted.current||currentTopic.current!==id)return;
   deleteJob.current=null;setRemoving(null);
   if(editing?.question?.id===removing.id){editorDirty.current=false;setEditing(null);}
   onChanged();await load();
  }catch(e){
   if(mounted.current&&currentTopic.current===id){setDeleteError((e as Error).message);if(!unknownWrite(e))deleteJob.current=null;}
  }finally{if(mounted.current&&currentTopic.current===id)setBusy(false);}
 }

 async function closeDelete(){
  if(busy)return;
  if(deleteJob.current&&!await ask('Chưa xác nhận kết quả xóa. Đóng và tải lại danh sách để kiểm tra?'))return;
  const refresh=!!deleteJob.current;setRemoving(null);deleteJob.current=null;if(refresh)await load();
 }

 async function reload(){
  if(orderJob&&!await ask('Chưa xác nhận thứ tự đã lưu. Tải lại danh sách để kiểm tra?','Tải lại'))return;
  if(editing&&editorDirty.current&&!await ask('Có thay đổi chưa lưu. Tải lại và bỏ thay đổi?','Tải lại'))return;
  if(await load()){setOrderJob(null);editorDirty.current=false;setEditing(null);}
 }

 const statusLabel=topic.ready?'Sẵn sàng':questions.length?'Chờ kiểm tra':'Chưa có câu hỏi';

 return <section ref={topRef} className="teacher-question-editor qf-canvas">
  <div className="qf-editor-layout">
   <div className="qf-main-column">
    <header className="qf-card qf-test-header">
     <div className="qf-test-header-stripe" aria-hidden="true"/>
     <NavLink className="qf-back-link" to="/giao-vien/bo-de"><ArrowLeft size={16}/>Danh sách Bộ đề</NavLink>
     <div className="qf-test-header-main">
      <div>
       <h1>{topic.title}</h1>
       <p className="qf-test-meta">
        <span>Khối {topic.grade}</span>
        {topic.programTitle&&<span>{topic.programTitle}</span>}
        <span>{topic.subject}</span>
        <span>Mã: {topic.externalId||topic.id}</span>
        {readOnly&&<span className="qf-readonly-pill">Kho chung · Chỉ xem</span>}
       </p>
      </div>
      <div className="qf-test-stats">
       <span className="qf-stat-pill"><b>{questions.length}</b> câu hỏi</span>
       <span className="qf-stat-pill">Tổng điểm: <b>{formatPoints(totalPoints)}</b></span>
       <span className={'teacher-state '+(topic.ready?'ready':'waiting')}>{statusLabel}</span>
      </div>
     </div>
     <div className="qf-test-actions">
      {!readOnly&&<>
       <Button type="button" size="sm" disabled={!data||loading||locked} onClick={()=>void openEditor(null)}><Plus size={16}/>Thêm câu hỏi</Button>
       <Button type="button" size="sm" variant="outline" disabled={!data||loading||locked} onClick={()=>void openBankPicker()}><Library size={16}/>Lấy từ ngân hàng đề</Button>
       <Button type="button" size="sm" variant="outline" disabled={loading||busy} onClick={()=>setFormsOpen(true)}><Download size={16}/>Nhập từ Google Forms</Button>
       <TopicAvailabilityAction topic={{...topic,questions:questions.length}} onSaved={()=>{onChanged();void load();}}/>
      </>}
      <Button type="button" size="sm" variant="outline" disabled={busy||loading} onClick={()=>void reload()}><RefreshCw size={15}/>Tải lại câu hỏi</Button>
     </div>
    </header>

    {notice&&<p role="status" className="qf-notice">{notice}</p>}
    {error&&<p role="alert" className="form-error">{error}</p>}
    {orderJob&&!busy&&<Button type="button" variant="outline" onClick={()=>void order(orderJob)}>Thử lại sắp xếp</Button>}
    {loading&&<p role="status" className="qf-loading">Đang tải câu hỏi…</p>}

    {data&&!questions.length&&!loading&&!editing&&<div className="question-empty qf-empty-card">
     <p>Bộ đề chưa có câu hỏi.</p>
     {!readOnly&&<div className="qf-empty-actions">
      <Button type="button" onClick={()=>void openEditor(null)}><Plus size={17}/>Thêm câu hỏi đầu tiên</Button>
      <Button type="button" variant="outline" onClick={()=>void openBankPicker()}><Library size={17}/>Lấy từ ngân hàng đề</Button>
      <Button type="button" variant="outline" onClick={()=>setFormsOpen(true)}><Download size={17}/>Nhập từ Google Forms</Button>
     </div>}
    </div>}

    {!readOnly&&data&&questions.length>0&&<div className="qf-bulk-toolbar" role="region" aria-label="Chọn nhanh và xóa hàng loạt">
     <div className="qf-bulk-left">
      <label className="qf-bulk-all">
       <input type="checkbox" aria-label="Chọn tất cả câu hỏi" checked={questions.length>0&&selectedIds.size===questions.length} onChange={e=>setSelectedIds(e.target.checked?new Set(questions.map(q=>q.id)):new Set())}/>
       <span>Tất cả ({questions.length})</span>
      </label>
      <div className="qf-bulk-chips">
       {typeStats.map(stat=><div key={stat.qtype} className={'bank-picker-chip'+(stat.selectedCount>0?' is-active':'')}>
        <button type="button" className="bank-picker-chip-main" aria-pressed={stat.allSelected} onClick={()=>setSelectedIds(prev=>toggleTypeSelection(prev,selectableMeta,stat.qtype))}>
         <span>{stat.label}</span>
         <b>{stat.selectedCount}/{stat.total}</b>
        </button>
        {stat.selectedCount>0&&<button type="button" className="bank-picker-chip-clear" aria-label={`Bỏ chọn dạng ${stat.label}`} title={`Bỏ chọn dạng ${stat.label}`} onClick={()=>setSelectedIds(prev=>deselectType(prev,questions,stat.qtype))}><X size={13}/></button>}
       </div>)}
      </div>
     </div>
     {selectedIds.size>0&&<div className="qf-bulk-actions">
      <Button type="button" size="sm" variant="ghost" disabled={locked} onClick={()=>setSelectedIds(new Set())}>Bỏ chọn</Button>
      <Button type="button" size="sm" variant="outline" className="qf-delete-btn" disabled={locked} onClick={()=>void openBulkDelete()}><Trash2 size={15}/>Xóa {selectedIds.size} câu đã chọn</Button>
     </div>}
    </div>}

    <ol className="question-editor-list qf-card-list">
     {questions.map((question,index)=>{
      if(editing?.question?.id===question.id&&question.qtype!=='unsupported'){
       return <li key={question.id} className="qf-list-item is-editing">
        <QuestionForm key={topic.id+'/'+question.id} inline questionNumber={index+1} initial={question} readOnly={readOnly} onDirtyChange={d=>{editorDirty.current=d;}} onSave={save} onClose={refresh=>{editorDirty.current=false;setEditing(null);if(refresh)void load();}}/>
       </li>;
      }
      const editable=question.qtype!=='unsupported';
      return <li key={question.id}
       className={'qf-list-item'+(draggingId===question.id?' is-dragging':'')+(dragOverId===question.id?' is-drag-over':'')}
       draggable={!readOnly&&!locked&&!editing}
       onDragStart={event=>{if(readOnly||locked||editing)return;setDraggingId(question.id);event.dataTransfer.effectAllowed='move';event.dataTransfer.setData('text/plain',question.id);}}
       onDragOver={event=>{if(!readOnly&&!locked&&!editing&&draggingId&&draggingId!==question.id){event.preventDefault();setDragOverId(question.id);}}}
       onDragLeave={()=>{if(dragOverId===question.id)setDragOverId(null);}}
       onDrop={event=>handleDrop(event,question.id)}
       onDragEnd={()=>{setDraggingId(null);setDragOverId(null);}}>
       <article className={'qf-card qf-preview-card'+(editable&&!readOnly?' is-clickable':'')+(selectedIds.has(question.id)?' is-selected':'')}>
        {!readOnly&&!editing&&<div className="qf-drag-handle" aria-hidden="true" title="Kéo để sắp xếp"><GripVertical size={18}/></div>}
        <div className="qf-preview-body" onClick={()=>{if(!readOnly&&editable&&!locked)void openEditor(question);}}>
         <div className="qf-preview-meta">
          {!readOnly&&<input type="checkbox" className="qf-card-checkbox" aria-label={'Chọn câu hỏi '+(index+1)} checked={selectedIds.has(question.id)} onClick={event=>event.stopPropagation()} onChange={event=>setSelectedIds(prev=>{const next=new Set(prev);if(event.target.checked)next.add(question.id);else next.delete(question.id);return next;})}/>}
          <span className="qf-question-badge">Câu {index+1}</span>
          <span>{questionTypeLabel(question)}</span>
          {editable&&<>
           <span>{formatPoints(question.points)} điểm</span>
           {question.required?<span className="qf-required-badge">Bắt buộc</span>:<span>Không bắt buộc</span>}
          </>}
         </div>
         <h3 className="qf-preview-title">{question.body}{question.required&&editable&&<span className="qf-required-star" aria-hidden="true"> *</span>}</h3>
         {question.editingIssue&&<p role="note" className="question-legacy-notice">{question.editingIssue}</p>}
         {question.qtype!=='unsupported'&&question.image&&question.qtype!=='hot'&&<div className="qf-preview-image-wrap"><TeacherImagePreview path={question.image} alt={'Ảnh câu hỏi '+(index+1)} className="qf-preview-image"/></div>}
         {question.qtype==='hot'&&question.image?<div className="qf-preview-hot-wrap">
          <div className="qf-region-stage is-readonly">
           <TeacherImagePreview path={question.image} alt={'Ảnh câu hỏi '+(index+1)} className="qf-region-image"/>
           {isValidHotRegion(question.answer)&&<div className="qf-region-box" style={{left:`${question.answer.x}%`,top:`${question.answer.y}%`,width:`${question.answer.w}%`,height:`${question.answer.h}%`}}/>}
          </div>
          <span className="qf-region-coords">{isValidHotRegion(question.answer)?`Vùng đáp án đúng: x=${question.answer.x}%, y=${question.answer.y}%, w=${question.answer.w}%, h=${question.answer.h}%`:'Chưa vẽ vùng đáp án đúng.'}</span>
         </div>:question.qtype==='mc'||question.qtype==='cb'?<ul className="qf-preview-options">
          {question.options.map((option,j)=>{
           const isCorrect=Array.isArray(question.answer)&&question.answer.includes(j);
           return <li key={j} className={isCorrect?'is-correct':undefined}>
            <span className={'qf-choice-indicator '+(question.qtype==='mc'?'is-radio':'is-check')} aria-hidden="true">{isCorrect&&<Check size={12}/>}</span>
            <div className="qf-preview-option-content">
             <span>{option.text}</span>
             {option.image&&<TeacherImagePreview path={option.image} alt={'Ảnh lựa chọn '+(j+1)} className="qf-preview-option-image"/>}
            </div>
            {isCorrect&&<span className="qf-correct-pill">Đúng</span>}
           </li>;
          })}
         </ul>:question.qtype==='match'&&question.rows?<ul className="qf-match-preview-list">
          {question.rows.map((row,i)=><li key={i} className="qf-match-preview-row">
           <span className="qf-match-piece is-left">{row.text}</span>
           <span className="qf-match-arrow" aria-hidden="true">↔</span>
           <span className="qf-match-piece is-right">{row.correct}</span>
           <span className="qf-match-points">{formatPoints(row.points)} điểm</span>
          </li>)}
         </ul>:question.qtype==='grid'&&question.rows?<div className="qf-grid-matrix-wrap">
          <table className="qf-grid-matrix is-preview">
           <thead><tr><th>Dòng</th>{question.options.map((opt,j)=><th key={j}>{opt.text}</th>)}<th className="qf-grid-points-col">Điểm</th></tr></thead>
           <tbody>{question.rows.map((row,i)=><tr key={i}>
            <td className="qf-grid-row-label">{row.text}</td>
            {question.options.map((opt,j)=><td key={j} className={row.correct===opt.text?'is-selected':undefined}>{row.correct===opt.text?<span className="qf-matrix-dot" aria-label="Đáp án đúng"><Check size={14}/></span>:null}</td>)}
            <td className="qf-grid-points-col">{formatPoints(row.points)}</td>
           </tr>)}</tbody>
          </table>
         </div>:null}
        </div>
        <footer className="qf-preview-actions">
         <Button type="button" size="sm" variant="outline" disabled={locked||!editable} aria-label={(readOnly?'Xem':'Sửa')+' câu hỏi '+(index+1)} onClick={()=>{if(editable)void openEditor(question);}}>{readOnly?<Eye size={15}/>:<Pencil size={15}/>}{readOnly?'Xem':'Sửa'}</Button>
         {!readOnly&&<>
          <Button type="button" size="sm" variant="ghost" disabled={locked||!editable} aria-label={'Nhân bản câu hỏi '+(index+1)} title="Nhân bản câu hỏi" onClick={()=>{if(editable)void duplicate(question);}}><Copy size={15}/>Nhân bản</Button>
          <Button type="button" size="sm" variant="ghost" disabled={locked||index===0} aria-label={'Đưa câu hỏi '+(index+1)+' lên'} title="Đưa lên" onClick={()=>move(index,-1)}><ArrowUp size={16}/></Button>
          <Button type="button" size="sm" variant="ghost" disabled={locked||index===questions.length-1} aria-label={'Đưa câu hỏi '+(index+1)+' xuống'} title="Đưa xuống" onClick={()=>move(index,1)}><ArrowDown size={16}/></Button>
          <Button type="button" size="sm" variant="ghost" className="qf-delete-btn" disabled={locked} aria-label={'Xóa câu hỏi '+(index+1)} title="Xóa câu hỏi" onClick={()=>{deleteJob.current=null;setDeleteError('');setRemoving(question);}}><Trash2 size={15}/>Xóa</Button>
         </>}
        </footer>
       </article>
      </li>;
     })}
    </ol>

    {editing&&editing.question===null&&<div ref={newCardRef} className="qf-new-card-wrap">
     <QuestionForm key={topic.id+'/new'} inline questionNumber={questions.length+1} readOnly={readOnly} onDirtyChange={d=>{editorDirty.current=d;}} onSave={save} onClose={refresh=>{editorDirty.current=false;setEditing(null);if(refresh)void load();}}/>
    </div>}
   </div>

   {!readOnly&&<aside className="qf-side-rail" aria-label="Công cụ nhanh">
    <button type="button" className="qf-rail-btn" title="Thêm câu hỏi" aria-label="Thêm câu hỏi nhanh" disabled={!data||loading||locked} onClick={()=>void openEditor(null)}><Plus size={22}/></button>
    <button type="button" className="qf-rail-btn" title="Lấy từ ngân hàng đề" aria-label="Lấy từ ngân hàng đề nhanh" disabled={!data||loading||locked} onClick={()=>void openBankPicker()}><Library size={20}/></button>
    <button type="button" className="qf-rail-btn" title="Nhập từ Google Forms" aria-label="Nhập từ Google Forms nhanh" disabled={loading||busy} onClick={()=>setFormsOpen(true)}><Download size={20}/></button>
    <button type="button" className="qf-rail-btn" title="Lên đầu trang" aria-label="Lên đầu trang" onClick={()=>topRef.current?.scrollIntoView?.({behavior:'smooth',block:'start'})}><ArrowUp size={20}/></button>
   </aside>}
  </div>

  {bankPickerOpen&&data&&<BankQuestionPickerDialog topic={topic} version={data.version} existingQuestions={questions} onClose={()=>setBankPickerOpen(false)} onImported={added=>{setBankPickerOpen(false);setNotice(`Đã thêm ${added} câu hỏi từ ngân hàng đề.`);onChanged();void load();}}/>}
  {formsOpen&&<FormsImportDialog topic={topic} onClose={()=>setFormsOpen(false)} onSaved={()=>{onChanged();void load();}} onOpenTopic={id=>{setFormsOpen(false);navigate('/giao-vien/bo-de/'+encodeURIComponent(id));}}/>}
  {bulkDeleteOpen&&<EditorDialog title="Xóa nhiều câu hỏi" busy={busy} onClose={()=>void closeBulkDelete()}><p className="question-delete-text">Bạn sắp xóa <b>{selectedQuestions.length}</b> câu hỏi khỏi bộ đề này. Thao tác này không ảnh hưởng đến các bộ đề nguồn.</p>{selectedSummary.length>0&&<ul className="qf-bulk-delete-summary">{selectedSummary.map(item=><li key={item.qtype}>{item.label}: <b>{item.count}</b> câu</li>)}</ul>}{bulkDeleteError&&<p role="alert" className="form-error">{bulkDeleteError}</p>}<footer className="question-form-actions"><Button type="button" variant="outline" disabled={busy} onClick={()=>void closeBulkDelete()}>Hủy</Button><Button type="button" disabled={busy} onClick={()=>void confirmBulkDelete()}>{busy?'Đang xóa…':`Xóa ${selectedQuestions.length} câu`}</Button></footer></EditorDialog>}
  {removing&&<EditorDialog title="Xóa câu hỏi" busy={busy} onClose={()=>void closeDelete()}><p className="question-delete-text">{removing.body}</p>{deleteError&&<p role="alert" className="form-error">{deleteError}</p>}<footer className="question-form-actions"><Button type="button" variant="outline" disabled={busy} onClick={()=>void closeDelete()}>Hủy</Button><Button type="button" disabled={busy} onClick={()=>void remove()}>{busy?'Đang xóa…':'Xóa câu hỏi'}</Button></footer></EditorDialog>}
  {confirmation}
 </section>;
}
