import {useEffect,useMemo,useRef,useState} from 'react';
import {ChevronDown,ChevronRight,Search,X} from 'lucide-react';
import {Button} from '../../../components/ui/button';
import {apiFetch,ApiError} from '../../../lib/api';
import {sortClasses} from '../../../../../../packages/shared/src/students';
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

interface SelectedItem{
 topicId:string;
 times:number|'';
 thr:number|'';
}

interface TopicOption{
 id:string;
 subject:string;
 title:string;
 questions:number;
 grade:number;
 missing?:boolean;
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

const fold=(value:string)=>
 value.normalize('NFD').replace(/\p{M}/gu,'').replace(/[đĐ]/g,'d').toLocaleLowerCase('vi');

function SubjectCheckbox({
 label,
 checked,
 indeterminate,
 disabled,
 onChange,
}:{
 label:string;
 checked:boolean;
 indeterminate:boolean;
 disabled:boolean;
 onChange:(checked:boolean)=>void;
}){
 const ref=useRef<HTMLInputElement>(null);
 useEffect(()=>{
  if(ref.current)ref.current.indeterminate=indeterminate;
 },[indeterminate]);
 return (
  <input
   ref={ref}
   type="checkbox"
   aria-label={label}
   checked={checked}
   disabled={disabled}
   onChange={event=>onChange(event.target.checked)}
  />
 );
}

export default function TaskDialog({open,catalog,day,classId,task,onClose,onSaved}:TaskDialogProps){
 const dialog=useRef<HTMLDialogElement>(null);
 const orderedClasses=useMemo(()=>sortClasses(catalog.classes),[catalog.classes]);
 const grades=useMemo(
  ()=>Array.from(new Set(orderedClasses.map(cls=>cls.grade))).sort((a,b)=>a-b),
  [orderedClasses],
 );

 const [activeGrade,setActiveGrade]=useState<number|null>(()=>{
  const cls=orderedClasses.find(item=>item.id===classId);
  return cls?cls.grade:(grades[0]??null);
 });

 const [selectedClasses,setSelectedClasses]=useState<string[]>(()=>{
  if(task)return classId?[classId]:[];
  if(classId)return [classId];
  const initialGrade=grades[0]??null;
  const first=orderedClasses.find(cls=>initialGrade===null||cls.grade===initialGrade);
  return first?[first.id]:[];
 });

 const [selectedItems,setSelectedItems]=useState<SelectedItem[]>(()=>
  task?.items.map(item=>({topicId:item.topicId,times:item.times,thr:item.thr}))||[],
 );
 const [defaultTimes,setDefaultTimes]=useState<number|''>(()=>task?.items[0]?.times??3);
 const [defaultThr,setDefaultThr]=useState<number|''>(()=>task?.items[0]?.thr??900);
 const [search,setSearch]=useState('');
 const [expandedSubjects,setExpandedSubjects]=useState<Record<string,boolean>>(()=>{
  const init:Record<string,boolean>={};
  if(task){
   for(const item of task.items){
    const match=catalog.topics.find(t=>t.id===item.topicId);
    const key=match?.subject||item.chude||'Khác';
    init[key]=true;
   }
  }
  return init;
 });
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
  ()=>orderedClasses.filter(cls=>activeGrade===null||cls.grade===activeGrade),
  [orderedClasses,activeGrade],
 );

 const topics=useMemo<TopicOption[]>(()=>{
  const ready:TopicOption[]=catalog.topics
   .filter(
    topic=>
     !(topic.effectiveScope==='private'&&!!catalog.actorId&&!!topic.ownerId&&topic.ownerId!==catalog.actorId)&&
     topic.ready&&
     topic.questions>0&&
     (activeGrade===null||topic.grade===activeGrade),
   )
   .map(topic=>({
    id:topic.id,
    subject:topic.subject||'Khác',
    title:topic.title,
    questions:topic.questions,
    grade:topic.grade,
   }));

  if(task){
   const knownIds=new Set(ready.map(t=>t.id));
   for(const item of task.items){
    if(!knownIds.has(item.topicId)){
     ready.push({
      id:item.topicId,
      subject:item.chude||'Bộ đề đã giao',
      title:item.test||item.topicId,
      questions:0,
      grade:activeGrade??0,
      missing:true,
     });
    }
   }
  }
  return ready;
 },[catalog.topics,catalog.actorId,activeGrade,task]);

 const filteredTopics=useMemo(()=>{
  const needle=fold(search.trim());
  if(!needle)return topics;
  return topics.filter(t=>fold(`${t.subject} ${t.title}`).includes(needle));
 },[topics,search]);

 const subjectGroups=useMemo(()=>{
  const map=new Map<string,TopicOption[]>();
  for(const topic of filteredTopics){
   const list=map.get(topic.subject)||[];
   list.push(topic);
   map.set(topic.subject,list);
  }
  return Array.from(map.entries()).map(([subject,list])=>({subject,topics:list}));
 },[filteredTopics]);

 const selectedMap=useMemo(
  ()=>new Map(selectedItems.map(item=>[item.topicId,item])),
  [selectedItems],
 );

 const locked=busy||uncertain;
 const taskClass=catalog.classes.find(cls=>cls.id===classId);
 const visibleIds=filteredTopics.map(t=>t.id);
 const allVisibleSelected=visibleIds.length>0&&visibleIds.every(id=>selectedMap.has(id));

 function switchGrade(nextGrade:number){
  if(locked||task||nextGrade===activeGrade)return;
  setActiveGrade(nextGrade);
  const nextClasses=orderedClasses.filter(cls=>cls.grade===nextGrade);
  setSelectedClasses(nextClasses[0]?[nextClasses[0].id]:[]);
  setSearch('');
  const validTopicIds=new Set(
   catalog.topics.filter(t=>t.grade===nextGrade).map(t=>t.id),
  );
  setSelectedItems(values=>values.filter(item=>validTopicIds.has(item.topicId)));
 }

 function toggleClass(id:string,checked:boolean){
  setSelectedClasses(current=>checked?(current.includes(id)?current:[...current,id]):current.filter(item=>item!==id));
 }

 function toggleTopic(topicId:string,checked:boolean){
  if(locked)return;
  setError('');
  setSelectedItems(current=>{
   if(checked){
    if(current.some(item=>item.topicId===topicId))return current;
    if(current.length>=50)return current;
    return [...current,{topicId,times:defaultTimes,thr:defaultThr}];
   }
   return current.filter(item=>item.topicId!==topicId);
  });
 }

 function toggleGroup(groupTopics:TopicOption[],checked:boolean){
  if(locked)return;
  setError('');
  const groupIds=new Set(groupTopics.map(t=>t.id));
  setSelectedItems(current=>{
   if(!checked)return current.filter(item=>!groupIds.has(item.topicId));
   const existing=new Set(current.map(item=>item.topicId));
   const added:SelectedItem[]=[];
   for(const t of groupTopics){
    if(!existing.has(t.id)&&current.length+added.length<50){
     added.push({topicId:t.id,times:defaultTimes,thr:defaultThr});
    }
   }
   return [...current,...added];
  });
 }

 function toggleAllVisible(checked:boolean){
  toggleGroup(filteredTopics,checked);
 }

 function updateItem(topicId:string,patch:Partial<Pick<SelectedItem,'times'|'thr'>>){
  setSelectedItems(current=>
   current.map(item=>item.topicId===topicId?{...item,...patch}:item),
  );
 }

 function handleDefaultTimes(raw:string){
  const next:number|''=raw===''?'':Number(raw);
  setDefaultTimes(next);
  setError('');
 }

 function handleDefaultThr(raw:string){
  const next:number|''=raw===''?'':Number(raw);
  setDefaultThr(next);
  setError('');
 }

 function applyCommonToSelected(){
  if(locked||!selectedItems.length)return;
  if(defaultTimes===''||defaultThr===''||!Number.isInteger(Number(defaultTimes))||Number(defaultTimes)<1||Number(defaultTimes)>20||!Number.isInteger(Number(defaultThr))||Number(defaultThr)<0||Number(defaultThr)>1000){
   setError('Số lần phải từ 1 đến 20 và điểm đạt từ 0 đến 1000.');
   return;
  }
  setError('');
  pending.current=null;
  setSelectedItems(values=>values.map(item=>({...item,times:Number(defaultTimes),thr:Number(defaultThr)})));
 }

 function toggleExpandSubject(subject:string){
  setExpandedSubjects(cur=>{
   const currentlyOpen=cur[subject]??(subjectGroups.length<=2||subjectGroups[0]?.subject===subject);
   return {...cur,[subject]:!currentlyOpen};
  });
 }

 function applyPreset(times:number,thr:number){
  if(locked)return;
  setDefaultTimes(times);
  setDefaultThr(thr);
  setError('');
  pending.current=null;
  setSelectedItems(values=>values.map(item=>({...item,times,thr})));
 }

 function close(){
  if(busy)return;
  if(uncertain&&!window.confirm('Chưa xác nhận kết quả lưu. Đóng cửa sổ và tải lại danh sách để kiểm tra?'))return;
  onClose();
 }

 async function submit(){
  if(!day||!selectedClasses.length||!selectedItems.length){
   setError('Chọn lớp và ít nhất một bộ đề trước khi lưu.');
   return;
  }
  const normalizedItems=selectedItems.map(item=>({
   topicId:item.topicId,
   times:item.times===''?NaN:Number(item.times),
   thr:item.thr===''?NaN:Number(item.thr),
  }));
  if(normalizedItems.some(item=>!Number.isInteger(item.times)||item.times<1||item.times>20||!Number.isInteger(item.thr)||item.thr<0||item.thr>1000)){
   setError('Số lần phải từ 1 đến 20 và điểm đạt từ 0 đến 1000.');
   return;
  }
  const payload=pending.current??{
   requestId:crypto.randomUUID(),
   day,
   classIds:[...selectedClasses].sort(),
   no:task?.no??null,
   items:normalizedItems,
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

    <section className="task-section task-topics-section" aria-label="Bộ đề giao">
     <div className="task-apply-bar">
      <b>Áp dụng chung:</b>
      <div className="task-default-inputs">
       <label>
        <span>Số lần</span>
        <input
         className="task-item-num"
         aria-label="Số lần"
         type="number"
         min={1}
         max={20}
         disabled={locked}
         value={defaultTimes}
         onChange={e=>handleDefaultTimes(e.target.value)}
        />
       </label>
       <label>
        <span>Điểm đạt</span>
        <input
         className="task-item-num"
         aria-label="Điểm đạt"
         type="number"
         min={0}
         max={1000}
         disabled={locked}
         value={defaultThr}
         onChange={e=>handleDefaultThr(e.target.value)}
        />
       </label>
      </div>
      <button
       type="button"
       className="task-apply-btn"
       disabled={locked||!selectedItems.length}
       onClick={applyCommonToSelected}
      >
       Áp dụng cho các test đã tick
      </button>
     </div>

     <div className="task-defaults-bar">
      <label className="task-search-box">
       <Search size={15}/>
       <input
        aria-label="Tìm chủ đề hoặc bộ đề"
        placeholder="Tìm chủ đề hoặc bộ đề…"
        value={search}
        disabled={locked}
        onChange={e=>setSearch(e.target.value)}
       />
      </label>
      <div className="task-presets">
       <span>Nhanh:</span>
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
      {filteredTopics.length>0&&(
       <button
        type="button"
        className={'task-text-btn'+(allVisibleSelected?' is-muted':'')}
        disabled={locked}
        onClick={()=>toggleAllVisible(!allVisibleSelected)}
       >
        {allVisibleSelected?'Bỏ chọn tất cả':'Chọn tất cả'}
       </button>
      )}
     </div>

     {subjectGroups.length>0?(
      <div className="task-subject-groups" role="group" aria-label="Danh sách chủ đề và bộ đề">
       {subjectGroups.map((group,index)=>{
        const selectedInGroup=group.topics.filter(t=>selectedMap.has(t.id)).length;
        const allInGroup=group.topics.length>0&&selectedInGroup===group.topics.length;
        const partialInGroup=selectedInGroup>0&&selectedInGroup<group.topics.length;
        const isExpanded=!!search.trim()||(expandedSubjects[group.subject]??(subjectGroups.length<=2||index===0||selectedInGroup>0));
        return (
         <div className={'task-subject-card'+(isExpanded?' is-expanded':'')} key={group.subject}>
          <div className="task-subject-head">
           <button
            type="button"
            className="task-subject-toggle"
            aria-expanded={isExpanded}
            aria-label={`${isExpanded?'Thu gọn':'Mở rộng'} ${group.subject}`}
            onClick={()=>toggleExpandSubject(group.subject)}
           >
            {isExpanded?<ChevronDown size={16}/>:<ChevronRight size={16}/>}
           </button>
           <SubjectCheckbox
            label={`Chọn chủ đề ${group.subject}`}
            checked={allInGroup}
            indeterminate={partialInGroup}
            disabled={locked}
            onChange={checked=>{
             toggleGroup(group.topics,checked);
             if(checked)setExpandedSubjects(cur=>({...cur,[group.subject]:true}));
            }}
           />
           <button
            type="button"
            className="task-subject-name-btn"
            onClick={()=>toggleExpandSubject(group.subject)}
           >
            {group.subject}
           </button>
           <span className={'task-subject-count'+(selectedInGroup>0?' is-active':'')}>
            {selectedInGroup}/{group.topics.length}
           </span>
          </div>
          {isExpanded&&(
           <div className="task-topic-list">
            {group.topics.map(topic=>{
             const picked=selectedMap.get(topic.id);
             return (
              <div
               key={topic.id}
               className={'task-topic-item'+(picked?' is-selected':'')}
              >
               <label className="task-topic-check">
                <input
                 type="checkbox"
                 aria-label={`${topic.subject} — ${topic.title}`}
                 checked={!!picked}
                 disabled={locked}
                 onChange={e=>toggleTopic(topic.id,e.target.checked)}
                />
                <span className="task-topic-title">{topic.title}</span>
                {topic.questions>0&&<small className="task-topic-meta">{topic.questions} câu</small>}
                {topic.missing&&<small className="task-topic-meta is-warn">Chưa sẵn sàng</small>}
               </label>
               <div className="task-topic-controls">
                <label>
                 <span>Số lần</span>
                 <input
                  className="task-item-num"
                  aria-label={`Số lần ${topic.title}`}
                  type="number"
                  min={1}
                  max={20}
                  disabled={locked||!picked}
                  value={picked?picked.times:''}
                  onChange={e=>{setError('');pending.current=null;updateItem(topic.id,{times:e.target.value===''?'':Number(e.target.value)});}}
                 />
                </label>
                <label>
                 <span>Điểm</span>
                 <input
                  className="task-item-num"
                  aria-label={`Điểm đạt ${topic.title}`}
                  type="number"
                  min={0}
                  max={1000}
                  disabled={locked||!picked}
                  value={picked?picked.thr:''}
                  onChange={e=>{setError('');pending.current=null;updateItem(topic.id,{thr:e.target.value===''?'':Number(e.target.value)});}}
                 />
                </label>
               </div>
              </div>
             );
            })}
           </div>
          )}
         </div>
        );
       })}
      </div>
     ):(
      <p className="task-empty-hint">
       {search.trim()
        ?'Không tìm thấy chủ đề hoặc bộ đề phù hợp.'
        :`Chưa có bộ đề sẵn sàng${activeGrade!==null?` cho Khối ${activeGrade}`:''}. Hãy mở bộ đề ở mục Bộ đề sau khi đủ câu hỏi và đáp án.`}
      </p>
     )}
    </section>
   </div>

   <section className="task-section task-classes-footer" aria-label="Lớp áp dụng">
    <div className="task-section-head">
     <div className="task-section-title">
      <span>Áp dụng cho lớp</span>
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

   <footer className="task-dialog-foot">
    <span className="task-dialog-summary">
     Đã chọn {selectedItems.length} bộ đề · {selectedClasses.length} lớp
    </span>
    <div className="task-dialog-actions">
     <Button type="button" variant="outline" disabled={busy} onClick={close}>Hủy</Button>
     <Button
      disabled={busy||!selectedItems.length||!selectedClasses.length}
      onClick={()=>void submit()}
     >
      {busy?'Đang lưu…':uncertain?'Thử lại':task?'Lưu thay đổi':'Giao nhiệm vụ'}
     </Button>
    </div>
   </footer>
  </dialog>
 );
}
