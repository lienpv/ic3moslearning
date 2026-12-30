import {useEffect,useMemo,useRef,useState} from 'react';
import {CalendarDays,Copy,Plus,Trash2} from 'lucide-react';
import {Button} from '../../components/ui/button';
import {apiFetch} from '../../lib/api';
import {useTeacherCache} from '../../lib/teacherCache';
import {readTeacherPref,resolveSavedClassId,writeTeacherPref} from '../../lib/teacherPrefs';
import {deriveSchoolFilterOptions,formatSuggestionHint,useAutoSuggestion} from '../../lib/useAutoClass';
import {sortClasses} from '../../../../../packages/shared/src/students';
import {formatClassOptionLabel,type SchoolRecord,type TeacherCatalog} from '../../../../../packages/shared/src/teacherCatalog';
import TaskDialog,{type AssignmentTask} from './components/TaskDialog';
import '../../components/roster-dialog.css';
import './assignments.css';

interface AssignmentResult{tasks:AssignmentTask[]}
interface CopyResult{copied:string[];needConfirm:string[];nothing:string[]}

function todayVN(){
 const date=new Date(Date.now()+7*60*60*1000);
 return date.toISOString().slice(0,10);
}

export default function AssignmentsPage({catalog,schools,storageKey}:{catalog:TeacherCatalog;schools?:SchoolRecord[];storageKey?:string}){
 const cache=useTeacherCache();
 const schoolOptions=useMemo(()=>deriveSchoolFilterOptions(schools,catalog.classes),[schools,catalog.classes]);
 const showSchoolFilter=schoolOptions.length>1;
 const [schoolFilter,setSchoolFilter]=useState(()=>{const saved=readTeacherPref(storageKey,'assignments.schoolId');return saved&&schoolOptions.some(s=>s.id===saved)?saved:'';});
 const effectiveSchoolFilter=showSchoolFilter&&schoolFilter&&schoolOptions.some(s=>s.id===schoolFilter)?schoolFilter:'';
 const orderedClasses=useMemo(()=>{
  const filtered=!effectiveSchoolFilter?catalog.classes:catalog.classes.filter(c=>c.schoolId===effectiveSchoolFilter||c.parentSchoolId===effectiveSchoolFilter);
  return sortClasses(filtered);
 },[catalog.classes,effectiveSchoolFilter]);
 const initialClassId=resolveSavedClassId(readTeacherPref(storageKey,'assignments.classId'),orderedClasses,orderedClasses[0]?.id||'');
 const [day,setDay]=useState(todayVN()),[classId,setClassId]=useState(initialClassId),[tasks,setTasks]=useState<AssignmentTask[]>(()=>cache?.get<AssignmentTask[]>(`assignments:${todayVN()}:${initialClassId}`)?.data??[]);
 const [loading,setLoading]=useState(()=>!cache?.get(`assignments:${todayVN()}:${initialClassId}`)),[error,setError]=useState(''),[dialogOpen,setDialogOpen]=useState(false),[editTask,setEditTask]=useState<AssignmentTask|undefined>();
 const copyRequest=useRef<{signature:string;id:string}|null>(null);const loadVersion=useRef(0);const manualClass=useRef(false);
 const [copyConfirm,setCopyConfirm]=useState<CopyResult|null>(null);
 const suggestion=useAutoSuggestion(catalog.classes,undefined,{enabled:catalog.classes.length>0});
 const isAutoSelected=!manualClass.current&&!!suggestion&&suggestion.classId===classId;
 const isAutoSchool=showSchoolFilter&&!manualClass.current&&!!suggestion?.schoolId&&suggestion.schoolId===effectiveSchoolFilter;
 useEffect(()=>{
  if(!manualClass.current&&suggestion){
   if(showSchoolFilter&&suggestion.schoolId&&schoolOptions.some(s=>s.id===suggestion.schoolId))setSchoolFilter(suggestion.schoolId);
   setClassId(suggestion.classId);
  }
 },[suggestion,showSchoolFilter,schoolOptions]);
 async function load(showSpinner=true){
  const version=++loadVersion.current,key=`assignments:${day}:${classId}`;if(showSpinner)setLoading(true);setError('');
  try{
   const result=await apiFetch<AssignmentResult>(`/api/teacher/assignments?day=${encodeURIComponent(day)}${classId?'&classId='+encodeURIComponent(classId):''}`);
   const next=result.tasks||[];
   cache?.set(key,next);
   if(version===loadVersion.current)setTasks(next);
  }catch(e){setError(e instanceof Error?e.message:'Chưa tải được nhiệm vụ.');}finally{if(version===loadVersion.current)setLoading(false);}
 }
 useEffect(()=>{const cached=cache?.get<AssignmentTask[]>(`assignments:${day}:${classId}`);setCopyConfirm(null);setTasks(cached?cached.data:[]);void load(!cached);return()=>{loadVersion.current++;};},[day,classId]);
 async function remove(task:AssignmentTask){
  const targetClass=task.classId||classId;
  if(!targetClass||!window.confirm(`Xóa nhiệm vụ bài học ${task.no}? Các nhiệm vụ sau giữ nguyên số.`))return;
  setError('');
  try{await apiFetch(`/api/teacher/assignments/${targetClass}/${day}/${task.no}`,{method:'DELETE'});cache?.invalidate('assignments:');await load();}catch(e){setError(e instanceof Error?e.message:'Chưa xóa được nhiệm vụ.');}
 }
 async function copy(confirm=false){
  if(!classId)return;
  setError('');
  try{
   const result=await apiFetch<CopyResult>('/api/teacher/assignments/copy',{method:'POST',body:JSON.stringify((()=>{const payload={toDay:day,classIds:[classId],confirm},signature=JSON.stringify(payload);if(copyRequest.current?.signature!==signature)copyRequest.current={signature,id:crypto.randomUUID()};return {...payload,requestId:copyRequest.current.id};})())});
   if(result.needConfirm.length&&!confirm){setCopyConfirm(result);return;}
   copyRequest.current=null;setCopyConfirm(null);cache?.invalidate('assignments:');await load();
  }catch(e){setError(e instanceof Error?e.message:'Chưa sao chép được nhiệm vụ.');}
 }
 return <div className="assignments-page">
  <div className="assignments-toolbar">
   <div className="assignments-filter-group">
    <label className="assignments-field"><span>Ngày</span><input aria-label="Ngày giao bài" type="date" value={day} onChange={e=>setDay(e.target.value)}/></label>
    {showSchoolFilter&&<label className="assignments-field"><span>Trường / Cơ sở{isAutoSchool&&suggestion&&<span className={'auto-class-badge'+(suggestion.status==='upcoming'?' is-upcoming':'')} title={formatSuggestionHint(suggestion)}>Theo TKB</span>}</span><select aria-label="Lọc theo trường giao bài" value={effectiveSchoolFilter} onChange={e=>{const next=e.target.value;manualClass.current=true;setSchoolFilter(next);writeTeacherPref(storageKey,'assignments.schoolId',next);const nextClasses=!next?sortClasses(catalog.classes):sortClasses(catalog.classes.filter(c=>c.schoolId===next||c.parentSchoolId===next));const nextClassId=nextClasses.some(c=>c.id===classId)?classId:(nextClasses[0]?.id||'');setClassId(nextClassId);writeTeacherPref(storageKey,'assignments.classId',nextClassId);}}><option value="">Tất cả</option>{schoolOptions.map(s=><option key={s.id} value={s.id}>{s.isBranch?`└ ${s.name}`:s.name}</option>)}</select></label>}
    <label className="assignments-field"><span>Lớp{isAutoSelected&&suggestion&&<span className={'auto-class-badge'+(suggestion.status==='upcoming'?' is-upcoming':'')} title={formatSuggestionHint(suggestion)}>Theo TKB</span>}</span><select aria-label="Lọc theo lớp giao bài" value={classId} onChange={e=>{const next=e.target.value;manualClass.current=true;setClassId(next);writeTeacherPref(storageKey,'assignments.classId',next);}}><option value="">Tất cả</option>{orderedClasses.map(c=><option key={c.id} value={c.id}>{formatClassOptionLabel(c,orderedClasses)}</option>)}</select></label>
    {suggestion&&classId!==suggestion.classId&&<button type="button" className="auto-class-jump" title={formatSuggestionHint(suggestion)} onClick={()=>{manualClass.current=false;if(showSchoolFilter&&suggestion.schoolId&&schoolOptions.some(s=>s.id===suggestion.schoolId))setSchoolFilter(suggestion.schoolId);setClassId(suggestion.classId);}}>Theo TKB: {suggestion.className} · {suggestion.slot}</button>}
    {!loading&&tasks.length>0&&<span className="assignments-count-pill">{tasks.length} nhiệm vụ</span>}
   </div>
   <div className="assignment-actions">
    <Button variant="outline" onClick={()=>void copy()} disabled={!classId}><Copy size={15}/>Sao chép từ ngày trước</Button>
    <Button onClick={()=>{setEditTask(undefined);setDialogOpen(true);}} disabled={!catalog.classes.length}><Plus size={15}/>Giao nhiệm vụ</Button>
   </div>
  </div>
  {copyConfirm&&<div className="assignment-confirm" role="alert"><b>Ngày đã có nhiệm vụ.</b><span>Sao chép sẽ nối thêm nhiệm vụ vào ngày này.</span><div><Button size="sm" onClick={()=>void copy(true)}>Xác nhận sao chép</Button><Button size="sm" variant="outline" onClick={()=>setCopyConfirm(null)}>Hủy</Button></div></div>}
  {error&&<p role="alert" className="form-error">{error}</p>}
  {loading?<p role="status">Đang tải nhiệm vụ…</p>:tasks.length?<div className="assignment-list">{tasks.map(task=><article className="assignment-card" key={(task.classId||classId)+'/'+task.no}><div className="assignment-card-head"><div className="assignment-card-title"><span className="assignment-card-badge">Nhiệm vụ</span><h2>{task.no}</h2>{task.className&&<span className="assignment-class-pill">{task.className}</span>}<span className="assignment-count-meta">{task.items.length} bộ đề</span></div><div className="roster-row-actions"><Button size="sm" variant="outline" onClick={()=>{setEditTask(task);setDialogOpen(true);}}>Sửa</Button><Button size="sm" variant="ghost" className="assignment-delete-btn" onClick={()=>void remove(task)}><Trash2 size={14}/>Xóa</Button></div></div><div className="assignment-topics">{task.items.map(item=><div className="assignment-topic" key={item.topicId}><div><small>{item.chude}</small><b>{item.test}</b></div><span>{item.times} lần · đạt {item.thr}/1000</span></div>)}</div></article>)}</div>:<div className="assignment-empty"><CalendarDays size={28}/><h2>Chưa có nhiệm vụ</h2><p>Chọn “Giao nhiệm vụ” để tạo bài cho lớp trong ngày này.</p></div>}
  {dialogOpen&&<TaskDialog key={editTask?`edit:${editTask.classId||classId}:${editTask.no}`:`new:${day}:${classId}`} open={dialogOpen} catalog={catalog} day={day} classId={editTask?.classId||classId||orderedClasses[0]?.id||''} task={editTask} onClose={()=>setDialogOpen(false)} onSaved={()=>{cache?.invalidate('assignments:');void load();}}/>}
 </div>;
}
