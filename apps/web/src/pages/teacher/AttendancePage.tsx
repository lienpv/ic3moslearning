import {useCallback,useEffect,useLayoutEffect,useMemo,useRef,useState} from 'react';
import {UserRoundX} from 'lucide-react';
import {apiFetch,ApiError} from '../../lib/api';
import {useTeacherCache} from '../../lib/teacherCache';
import {attState,isActive} from '../../../../../packages/shared/src/periods';
import {SLOTS,type SlotCode} from '../../../../../packages/shared/src/roster';
import {sortClasses,sortStudentsByName} from '../../../../../packages/shared/src/students';
import {formatClassOptionLabel,loginModeLabel,resolveLoginMode,type SchoolRecord,type TeacherClass} from '../../../../../packages/shared/src/teacherCatalog';
import {deriveSchoolFilterOptions,formatSuggestionHint,useAutoSuggestion} from '../../lib/useAutoClass';
import EditorDialog,{useEditorConfirm} from './components/EditorDialog';
import {Button} from '../../components/ui/button';
import {attendanceCell,attendanceCounts,compareSessions,displayDay,displayTime,draftCell,editAttendanceDraft,newAttendanceDraft,previousDay,todayVN,type AttendanceData,type AttendanceDraft,type AttendanceSession,type AttendanceStudent} from './attendanceModel';
import './regular-attendance.css';
import './attendance-reference.css';
interface Props{classes:TeacherClass[];schools?:SchoolRecord[];onAddStudent?:(classId:string,day:string)=>void;revision?:number;storageKey?:string;notes?:Record<string,string>}
function Counts({counts}:{counts:{present:number;absent:number;off:number}}){return <span className="attendance-counts" aria-label={'Có mặt '+counts.present+', Vắng '+counts.absent+(counts.off?', Nghỉ học '+counts.off:'')}><b>{counts.present}</b><span> · </span><b>{counts.absent}</b>{counts.off>0&&<><span> · </span><b>{counts.off}</b></>}</span>;}
export default function AttendancePage({classes,schools,onAddStudent,revision=0,storageKey='',notes={}}:Props){
 const cache=useTeacherCache();
 const {ask,confirmation}=useEditorConfirm();
 const schoolOptions=useMemo(()=>deriveSchoolFilterOptions(schools,classes),[schools,classes]);
 const showSchoolFilter=schoolOptions.length>1;
 const prefix='ic3.attendance.'+storageKey;
 const [schoolFilter,setSchoolFilter]=useState(()=>{try{const saved=localStorage.getItem(prefix+'.school');if(saved&&schoolOptions.some(s=>s.id===saved))return saved;}catch{}return '';});
 const effectiveSchoolFilter=showSchoolFilter&&schoolFilter&&schoolOptions.some(s=>s.id===schoolFilter)?schoolFilter:'';
 const orderedClasses=useMemo(()=>{
  const filtered=!effectiveSchoolFilter?classes:classes.filter(c=>c.schoolId===effectiveSchoolFilter||c.parentSchoolId===effectiveSchoolFilter);
  return sortClasses(filtered);
 },[classes,effectiveSchoolFilter]);
 const [classId,setClassId]=useState(()=>{try{const saved=localStorage.getItem(prefix+'.class');if(orderedClasses.some(cls=>cls.id===saved))return saved!;}catch{}return orderedClasses[0]?.id||'';});
 const [snapshot,setSnapshot]=useState<{classId:string;value:AttendanceData}|null>(()=>{const initial=classId?cache?.get<AttendanceData>(`attendance:${classId}`):undefined;return initial?{classId,value:initial.data}:null;});
 const data=snapshot?.classId===classId?snapshot.value:null;
 const preferredPeriods=useCallback(()=>{try{return localStorage.getItem(prefix+'.periods.'+classId)==='1'?1:2;}catch{return 2;}},[prefix,classId]);
 const [draft,setDraft]=useState<AttendanceDraft>(()=>newAttendanceDraft(null,todayVN()));
 const [dirty,setDirty]=useState(false),[error,setError]=useState(''),[autoError,setAutoError]=useState(''),[message,setMessage]=useState(''),[loadError,setLoadError]=useState(false);
 const [loading,setLoading]=useState(false),[saving,setSaving]=useState(false),[uncertain,setUncertain]=useState(false);
 const [returnError,setReturnError]=useState('');
 const [returning,setReturning]=useState<{student:AttendanceStudent;day:string}|null>(null);
 const frozen=saving||uncertain,disabled=frozen||loading;
 const request=useRef<{payload:string;id:string}|null>(null),generation=useRef(0),owner=useRef(''),loadedOwner=useRef(''),manualClass=useRef(false),draftRef=useRef(draft),grid=useRef<HTMLDivElement>(null);
 draftRef.current=draft;
 const onAutoError=useCallback((value:string|null)=>setAutoError(value||''),[]);
 const suggestion=useAutoSuggestion(classes,onAutoError,{enabled:classes.length>0});
 const isAutoSelected=!manualClass.current&&!!suggestion&&suggestion.classId===classId;
 const isAutoSchool=showSchoolFilter&&!manualClass.current&&!!suggestion?.schoolId&&suggestion.schoolId===effectiveSchoolFilter;
 const load=useCallback(async()=>{
  if(!classId){setLoading(false);setError('');return null;}
  const sequence=++generation.current;setLoading(true);setError('');setLoadError(false);
  try{const response=await apiFetch<AttendanceData>('/api/teacher/classes/'+classId+'/attendance');cache?.set(`attendance:${classId}`,response);if(sequence!==generation.current)return null;loadedOwner.current=classId;setSnapshot({classId,value:response});return response;}
  catch(e){if(sequence===generation.current){setError(e instanceof Error?e.message:'Chưa tải được điểm danh.');setLoadError(true);}return null;}
  finally{if(sequence===generation.current)setLoading(false);}
 },[classId,cache]);
 useEffect(()=>{
  const sameClass=owner.current===classId&&loadedOwner.current===classId;owner.current=classId;
  const cached=classId?cache?.get<AttendanceData>(`attendance:${classId}`):undefined;
  if(!sameClass){
   if(cached)setSnapshot({classId,value:cached.data});
   setDraft(newAttendanceDraft(cached?.data??null,draftRef.current.day,preferredPeriods()));setDirty(false);setMessage('');setUncertain(false);request.current=null;
  }
  void load().then(value=>{if(!value)return;setDraft(current=>{
   if(!sameClass){
    const next=newAttendanceDraft(value,current.day,preferredPeriods());
    return !next.slot&&current.slot&&next.n===0&&next.day===todayVN()?{...next,slot:current.slot}:next;
   }
   const present={...current.present};for(const student of value.students)if(!(student.id in present))present[student.id]=isActive(student.periods,current.makeUpFor||current.day);
   return {...current,present};
  });});
  return()=>{generation.current++;};
 },[classId,revision,load,preferredPeriods,cache]);
 useEffect(()=>{
  if(!frozen&&!dirty&&!manualClass.current&&suggestion){
   if(showSchoolFilter&&suggestion.schoolId&&schoolOptions.some(s=>s.id===suggestion.schoolId)){
    setSchoolFilter(suggestion.schoolId);
   }
   setClassId(suggestion.classId);
  }
 },[suggestion,frozen,dirty,showSchoolFilter,schoolOptions]);
 useEffect(()=>{
  if(!dirty&&draft.n===0&&!draft.slot&&draft.day===todayVN()&&suggestion&&classId===suggestion.classId){
   setDraft(current=>current.n===0&&!current.slot&&current.day===todayVN()?{...current,slot:suggestion.slot}:current);
  }
 },[suggestion,classId,dirty,draft.n,draft.slot,draft.day]);
 useEffect(()=>{try{if(classId)localStorage.setItem(prefix+'.class',classId);}catch{}},[classId,prefix]);
 useEffect(()=>{try{if(showSchoolFilter){if(schoolFilter)localStorage.setItem(prefix+'.school',schoolFilter);else localStorage.removeItem(prefix+'.school');}}catch{}},[schoolFilter,showSchoolFilter,prefix]);
 useEffect(()=>{if(!dirty&&!uncertain)return;const warn=(event:BeforeUnloadEvent)=>event.preventDefault();window.addEventListener('beforeunload',warn);return()=>window.removeEventListener('beforeunload',warn);},[dirty,uncertain]);
 useLayoutEffect(()=>{if(grid.current)grid.current.scrollLeft=grid.current.scrollWidth;},[classId,draft.day,draft.n,!!data]);
 const students=useMemo(()=>sortStudentsByName(data?.students??[]),[data?.students]),allSessions=useMemo(()=>[...(data?.sessions??[])].sort(compareSessions),[data]);
 const selected=allSessions.find(session=>session.day===draft.day&&session.n===draft.n)??null;
 const history=allSessions.filter(session=>session.id!==selected?.id);
 const totalPeriods=allSessions.reduce((sum,session)=>sum+session.periods,0),referenceDay=draft.makeUpFor||draft.day;
 const counts=attendanceCounts(students,student=>draftCell(student,draft));
 useLayoutEffect(()=>{
  const node=grid.current;if(!node)return;
  const table=node.querySelector('table'),column=node.querySelector<HTMLElement>('thead .attendance-grid-preview'),elevation=node.querySelector<HTMLElement>('.attendance-preview-elevation');
  if(!table||!column||!elevation)return;
  const actions=node.parentElement?.querySelector<HTMLElement>('.attendance-grid-actions'),space=node.parentElement?.querySelector<HTMLElement>('.attendance-footer-space');
  function update(){const bounds=column!.getBoundingClientRect(),tableBounds=table!.getBoundingClientRect();elevation!.style.left=(bounds.left-node!.getBoundingClientRect().left-node!.clientLeft+node!.scrollLeft)+'px';elevation!.style.top=(bounds.top-tableBounds.top)+'px';elevation!.style.width=bounds.width+'px';elevation!.style.height=(tableBounds.bottom-bounds.top)+'px';if(actions&&space){const gridBounds=node!.getBoundingClientRect();actions.style.left=gridBounds.left+'px';actions.style.width=gridBounds.width+'px';space.style.height=actions.getBoundingClientRect().height+'px';}}
  update();const observer=typeof ResizeObserver==='undefined'?null:new ResizeObserver(update);observer?.observe(node);observer?.observe(table);if(actions)observer?.observe(actions);node.addEventListener('scroll',update,{passive:true});window.addEventListener('resize',update);
  return()=>{observer?.disconnect();node.removeEventListener('scroll',update);window.removeEventListener('resize',update);};
 },[classId,draft.day,draft.n,!!data,history.length]);
 async function guard(){return !dirty||await ask('Có thay đổi chưa lưu. Bỏ các thay đổi này?','Bỏ thay đổi');}
 function replace(next:AttendanceDraft){setDraft(next);setDirty(false);setError('');setMessage('');request.current=null;}
 function change(edit:(current:AttendanceDraft)=>AttendanceDraft){setDraft(edit);setDirty(true);setMessage('');setError('');}
 async function changeDay(day:string){if(day>todayVN()){setError('Không thể điểm danh cho ngày tương lai.');return;}if(!day||day===draft.day||!await guard())return;replace(newAttendanceDraft(data,day,preferredPeriods()));}
 async function changeSchool(value:string){
  if(value===schoolFilter||!await guard())return;
  manualClass.current=true;
  setSchoolFilter(value);
  const nextClasses=!value?sortClasses(classes):sortClasses(classes.filter(c=>c.schoolId===value||c.parentSchoolId===value));
  if(!nextClasses.some(c=>c.id===classId))setClassId(nextClasses[0]?.id||'');
 }
 async function changeClass(value:string){if(value===classId||!await guard())return;manualClass.current=true;setClassId(value);}
 async function jumpToSuggestion(){
  if(!suggestion||!await guard())return;
  manualClass.current=false;
  if(showSchoolFilter&&suggestion.schoolId&&schoolOptions.some(s=>s.id===suggestion.schoolId))setSchoolFilter(suggestion.schoolId);
  setClassId(suggestion.classId);
 }
 async function selectSession(session:AttendanceSession){if(data&&await guard())replace(editAttendanceDraft(data,session));}
 async function startNew(){if(await guard())replace(newAttendanceDraft(data,draft.day,preferredPeriods()));}
 function togglePresent(studentId:string){change(current=>({...current,present:{...current.present,[studentId]:!current.present[studentId]},unknown:current.unknown.filter(id=>id!==studentId)}));}
 function toggleLeave(studentId:string){change(current=>{const leave=!current.off.includes(studentId);return {...current,off:leave?[...current.off,studentId]:current.off.filter(id=>id!==studentId),present:{...current.present,[studentId]:!leave},unknown:current.unknown.filter(id=>id!==studentId)};});}
 function changeMakeUp(value:string|null){change(current=>{
  if(value===null&&current.n===0){const next=newAttendanceDraft(data,current.day,current.periods);return {...current,makeUpFor:null,present:next.present,copiedFrom:next.copiedFrom,off:[],supplement:[],unknown:[]};}
  return {...current,makeUpFor:value,present:Object.fromEntries(students.map(student=>[student.id,isActive(student.periods,value||current.day)])),off:[],supplement:[],unknown:[],copiedFrom:''};
 });}
 async function save(){
  if(!data||!classId)return;
  if(draft.day>todayVN()){setError('Không thể điểm danh cho ngày tương lai.');return;}
  if(draft.makeUpFor!==null&&(!draft.makeUpFor||draft.makeUpFor>=draft.day)){setError('Hãy chọn ngày được học bù trước ngày điểm danh.');return;}
  if(draft.periods===2&&(draft.slot==='S5'||draft.slot==='C3')){setError('Hai tiết liền nhau không thể bắt đầu ở tiết '+draft.slot+'. Hãy đổi Số tiết hoặc Tiết bắt đầu.');return;}
  if(draft.off.length&&!await ask('Cho '+draft.off.length+' học sinh nghỉ học từ ngày '+displayDay(draft.day)+'? '+students.filter(student=>draft.off.includes(student.id)).map(student=>student.fullName).join(', '),'Lưu'))return;
  const absent=students.filter(student=>isActive(student.periods,referenceDay)&&!draft.present[student.id]&&!draft.off.includes(student.id)).map(student=>student.id);
  const payload={day:draft.day,n:draft.n,slot:draft.slot,periods:draft.periods,makeUpFor:draft.makeUpFor,absent,off:draft.off,supplement:draft.supplement};
  const fingerprint=JSON.stringify(payload);if(!request.current||request.current.payload!==fingerprint)request.current={payload:fingerprint,id:crypto.randomUUID()};
  setSaving(true);setError('');setMessage('');
  try{
   const result=await apiFetch<{n:number;sessions?:AttendanceSession[]}|null>('/api/teacher/classes/'+classId+'/attendance',{method:'PUT',body:JSON.stringify({...payload,requestId:request.current.id})});
   setUncertain(false);request.current=null;setDirty(false);
   if(result?.n)setDraft(current=>({...current,n:result.n,off:[],supplement:[]}));
   try{localStorage.setItem(prefix+'.periods.'+classId,String(draft.periods));}catch{}
   cache?.invalidate(`attendance:${classId}`);
   cache?.invalidate('stats:');
   const refreshed=await load();if(refreshed){replace(newAttendanceDraft(refreshed,draft.day,draft.periods));setMessage('Đã lưu lúc '+displayTime(Date.now()));}
  }catch(e){setUncertain(!(e instanceof ApiError)||e.status===0||e.status>=500||e.status===429);setError(e instanceof Error?e.message:'Chưa lưu được điểm danh.');}
  finally{setSaving(false);}
 }
 async function openReturn(student:AttendanceStudent){if(await guard()){setReturnError('');setReturning({student,day:draft.day});}}
 async function returnStudent(){
  if(!returning?.day)return;setSaving(true);setReturnError('');
  try{await apiFetch('/api/teacher/classes/'+classId+'/attendance/return',{method:'POST',body:JSON.stringify({studentId:returning.student.id,day:returning.day})});setReturning(null);const refreshed=await load();if(refreshed){replace(selected?editAttendanceDraft(refreshed,selected):newAttendanceDraft(refreshed,draft.day,preferredPeriods()));setMessage('Đã cho học lại.');}}
  catch(e){setReturnError(e instanceof Error?e.message:'Chưa ghi nhận được ngày học lại.');}finally{setSaving(false);}
 }
 async function deleteSession(){
  if(!selected||!await ask('Xóa buổi '+(selected.slot||selected.n)+' ('+selected.periods+' tiết) ngày '+displayDay(selected.day)+'?','Xóa buổi'))return;
  setSaving(true);setError('');
  try{await apiFetch('/api/teacher/classes/'+classId+'/attendance/'+selected.id,{method:'DELETE'});const refreshed=await load();if(refreshed)replace(newAttendanceDraft(refreshed,draft.day,preferredPeriods()));}
  catch(e){setError(e instanceof Error?e.message:'Chưa xóa được buổi điểm danh.');}finally{setSaving(false);}
 }
 const info=selected?(selected.source==='import'?'Nhập từ file điểm danh cũ':'Đã lưu lúc '+displayTime(selected.savedAt)):'';
 return <section className="regular-page attendance-reference">
  <div className="regular-toolbar attendance-reference-toolbar">
   <label>Ngày<input aria-label="Ngày điểm danh" type="date" max={todayVN()} value={draft.day} disabled={frozen} onChange={event=>void changeDay(event.target.value)}/></label>
   {showSchoolFilter&&<label>Trường / Cơ sở{isAutoSchool&&suggestion&&<span className={'auto-class-badge'+(suggestion.status==='upcoming'?' is-upcoming':'')} title={formatSuggestionHint(suggestion)}>Theo TKB</span>}<select aria-label="Trường điểm danh" value={effectiveSchoolFilter} disabled={frozen} onChange={event=>void changeSchool(event.target.value)}><option value="">Tất cả</option>{schoolOptions.map(s=><option key={s.id} value={s.id}>{s.isBranch?`└ ${s.name}`:s.name}</option>)}</select></label>}
   <label>Lớp{isAutoSelected&&suggestion&&<span className={'auto-class-badge'+(suggestion.status==='upcoming'?' is-upcoming':'')} title={formatSuggestionHint(suggestion)}>Theo TKB</span>}<select aria-label="Lớp điểm danh" value={classId} disabled={frozen} onChange={event=>void changeClass(event.target.value)}><option value="">— Chọn lớp —</option>{[...new Set(orderedClasses.map(cls=>cls.grade))].sort((a,b)=>a-b).map(grade=><optgroup key={grade} label={'Khối '+grade}>{orderedClasses.filter(cls=>cls.grade===grade).map(cls=><option key={cls.id} value={cls.id}>{formatClassOptionLabel(cls,orderedClasses)}</option>)}</optgroup>)}</select></label>
   {suggestion&&classId!==suggestion.classId&&<button type="button" className="auto-class-jump" disabled={frozen} title={formatSuggestionHint(suggestion)} onClick={()=>void jumpToSuggestion()}>Theo TKB: {suggestion.className} · {suggestion.slot}</button>}
   {data&&<span className={'teacher-state '+(resolveLoginMode(data)==='free'?'is-login-free':resolveLoginMode(data)==='pin'?'is-lock-pin':'is-lock-attendance')}>Chế độ HS: {loginModeLabel(resolveLoginMode(data))}</span>}
  </div>
  {error&&<p role="alert" className="form-error">{error}{loadError&&classId&&<Button variant="ghost" size="sm" disabled={disabled} onClick={()=>void load().then(value=>{if(value)replace(newAttendanceDraft(value,draft.day,preferredPeriods()));})}>Tải lại</Button>}</p>}
  {autoError&&<p role="alert" className="form-error">Chưa thể tự chọn lớp: {autoError}</p>}
  {loading&&!data&&<p role="status">Đang tải điểm danh…</p>}
  {!classId&&<p className="attendance-empty">{classes.length?'Chọn ngày và lớp để điểm danh.':'Chưa có lớp nào.'}</p>}
  {data&&<>
   {selected&&<div className="attendance-session-info"><span>{info}</span><Button variant="ghost" size="sm" disabled={disabled} onClick={()=>void startNew()}>+ Buổi mới</Button></div>}
   {draft.copiedFrom&&<p className="attendance-copy-notice">Đã chép danh sách vắng từ buổi {draft.copiedFrom} cùng ngày. Hãy sửa nếu có khác.</p>}
   {draft.makeUpFor!==null&&<p className="attendance-makeup-notice">Học bù: danh sách tính theo ngày được bù{draft.makeUpFor?' ('+displayDay(draft.makeUpFor)+')':''}. Mặc định cả lớp có mặt; không có lựa chọn Nghỉ học.</p>}
   <div ref={grid} className="attendance-grid-wrap" aria-busy={loading} tabIndex={0} aria-label="Bảng điểm danh">
    <table className="attendance-grid">
     <thead><tr className="attendance-grid-summary"><th className="attendance-grid-number" rowSpan={2} scope="col">#</th><th className="attendance-grid-name" rowSpan={2} scope="col">Học sinh</th><th colSpan={history.length+2}><strong>Số tiết lớp đã học: <span className="attendance-total">{totalPeriods} tiết</span></strong></th><th className="attendance-grid-editor" rowSpan={2} scope="col">
      <div className="attendance-grid-fields">{selected&&<span role="heading" aria-level={2} aria-label={'Sửa buổi '+selected.n}>Sửa</span>}<input type="date" aria-label="Ngày buổi điểm danh" max={todayVN()} value={draft.day} disabled={disabled} onChange={event=>void changeDay(event.target.value)}/></div>
      <div className="attendance-grid-fields"><select aria-label="Số tiết" title="Số tiết" value={draft.periods} disabled={disabled} onChange={event=>change(current=>({...current,periods:Number(event.target.value) as 1|2}))}><option value={1}>1</option><option value={2}>2</option></select><select aria-label="Tiết bắt đầu" title="Tiết bắt đầu" value={draft.slot} disabled={disabled} onChange={event=>change(current=>({...current,slot:event.target.value as SlotCode|''}))}><option value="">-</option>{SLOTS.map(slot=><option key={slot} value={slot}>{slot}</option>)}</select></div>
      <div className="attendance-grid-fields"><label><input type="checkbox" aria-label="Buổi bù" checked={draft.makeUpFor!==null} disabled={disabled} onChange={event=>changeMakeUp(event.target.checked?'':null)}/>Bù</label>{draft.makeUpFor!==null&&<input type="date" aria-label="Bù cho ngày" title="Bù cho ngày (bắt buộc)" required max={previousDay(draft.day)} value={draft.makeUpFor} disabled={disabled} onChange={event=>changeMakeUp(event.target.value)}/>}</div>
     </th></tr><tr>{history.map(session=><th key={session.id} className="attendance-grid-history" scope="col"><button className="attendance-session-title" disabled={disabled} onClick={()=>void selectSession(session)} aria-label={'Sửa buổi '+session.n+', '+displayDay(session.day)} title="Bấm để sửa buổi này"><span>{displayDay(session.day)}</span><small>{session.periods} tiết{session.slot?' · '+session.slot:''}</small>{session.makeUpFor&&<small className="attendance-grid-makeup">Bù {displayDay(session.makeUpFor)}</small>}</button></th>)}<th className="attendance-grid-preview" scope="col" title="Điểm danh đang nhập (chưa lưu)"><span>{displayDay(draft.day)}</span><small>{draft.periods} tiết{draft.slot?' · '+draft.slot:''}</small>{draft.makeUpFor&&<small className="attendance-grid-makeup">Bù {displayDay(draft.makeUpFor)}</small>}</th><th className="attendance-grid-spacer"/></tr></thead>
     <tbody>{students.map((student,index)=>{
      const state=attState(student.periods,referenceDay),isOff=draft.off.includes(student.id),preview=draftCell(student,draft);
      return <tr key={student.id} data-student-id={student.id} className={state.state==='on'&&!isOff?'attendance-grid-active':'attendance-grid-inactive'} onClick={event=>{if(disabled||state.state!=='on'||isOff||(event.target as HTMLElement).closest('button,input,a,label,select'))return;togglePresent(student.id);}}>
       <td className="attendance-grid-number">{index+1}</td><th scope="row" className="attendance-grid-name">{student.fullName}{notes[student.id]&&<span className="attendance-student-note"> · {notes[student.id]}</span>}</th>
       {history.map(session=>{const cell=attendanceCell(student,session);return <td key={session.id} className="attendance-grid-mark" data-cell={cell.value} title={cell.value==='unknown'?'File cũ không có dấu cho em này ở buổi này':undefined}>{cell.label}</td>;})}
       <td className="attendance-grid-mark attendance-grid-preview" data-cell={preview.value} title="Điểm danh hiện tại">{preview.label}</td><td className="attendance-grid-spacer"/>
       <td className="attendance-grid-editor">{state.state==='on'?<div className="attendance-grid-person"><input type="checkbox" aria-label={'Có mặt '+student.fullName} title="Có mặt" checked={!!draft.present[student.id]&&!isOff} disabled={disabled||isOff} onChange={()=>togglePresent(student.id)}/>{draft.makeUpFor===null&&<button type="button" className={'attendance-leave'+(isOff?' is-off':'')} title={isOff?'Bỏ nghỉ học':'Nghỉ học'} aria-label={isOff?'Bỏ nghỉ học':'Nghỉ học'} aria-pressed={isOff} disabled={disabled} onClick={()=>toggleLeave(student.id)}><UserRoundX size={14}/><span>{isOff?'Bỏ nghỉ':'Nghỉ học'}</span></button>}{draft.unknown.includes(student.id)&&<span title="File cũ không có dấu cho em này ở buổi này">?</span>}</div>:draft.makeUpFor!==null?'–':state.state==='off'?<><div className="attendance-enrollment-note">Nghỉ từ {displayDay(state.since)}</div><Button size="sm" variant="outline" disabled={disabled} onClick={()=>void openReturn(student)}>Học lại</Button></>:<><div className="attendance-enrollment-note">Vào học {displayDay(state.since)}</div><label className="attendance-grid-supplement"><input type="checkbox" aria-label={'Bổ sung '+student.fullName} checked={draft.supplement.some(value=>value.studentId===student.id)} disabled={disabled} onChange={event=>{const checked=event.target.checked;change(current=>({...current,supplement:checked?[...current.supplement.filter(value=>value.studentId!==student.id),{studentId:student.id,from:current.day}]:current.supplement.filter(value=>value.studentId!==student.id)}));}}/>Bổ sung {displayDay(draft.day)}</label></>}</td>
      </tr>;
     })}{!students.length&&<tr><td colSpan={history.length+5} className="attendance-empty">Lớp chưa có học sinh.</td></tr>}</tbody>
     <tfoot><tr><td className="attendance-grid-number"/><th scope="row" className="attendance-grid-name">Có mặt · Vắng</th>{history.map(session=><td key={session.id}><Counts counts={attendanceCounts(students,student=>attendanceCell(student,session))}/></td>)}<td className="attendance-grid-preview"><Counts counts={counts}/></td><td className="attendance-grid-spacer"/><td className="attendance-grid-editor"><Counts counts={counts}/></td></tr></tfoot>
    </table><div className="attendance-preview-elevation" aria-hidden="true"/>
   </div>
   <div className="attendance-footer-space"><div className="attendance-grid-actions">{onAddStudent&&<Button size="sm" variant="outline" disabled={disabled} onClick={()=>onAddStudent(classId,draft.day)}>+ Thêm học sinh</Button>}<span role="status" className="attendance-save-message">{message}</span><div><Button variant="outline" disabled={disabled} onClick={()=>change(current=>({...current,present:Object.fromEntries(students.filter(student=>isActive(student.periods,referenceDay)).map(student=>[student.id,true])),off:[],unknown:[],copiedFrom:''}))}>Tất cả có mặt</Button>{selected&&<Button variant="outline" disabled={disabled} onClick={()=>void deleteSession()}>Xóa buổi này</Button>}<Button disabled={saving||loading||!classId||draft.day>todayVN()} onClick={()=>void save()}>{saving?'Đang lưu…':'Lưu điểm danh'}</Button></div></div></div>
  </>}
  {returning&&<EditorDialog title={'Cho '+returning.student.fullName+' học lại từ ngày nào?'} busy={saving} onClose={()=>setReturning(null)}>{returnError&&<p role="alert" className="form-error">{returnError}</p>}<label className="attendance-return-date">Ngày học lại<input type="date" aria-label="Ngày học lại" value={returning.day} disabled={saving} onChange={event=>setReturning({...returning,day:event.target.value})}/></label><footer className="question-form-actions"><Button variant="outline" disabled={saving} onClick={()=>setReturning(null)}>Hủy</Button><Button disabled={saving||!returning.day} onClick={()=>void returnStudent()}>Học lại</Button></footer></EditorDialog>}
  {confirmation}
 </section>;
}
