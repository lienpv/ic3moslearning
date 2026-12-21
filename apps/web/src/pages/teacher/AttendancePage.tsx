import {useCallback,useEffect,useMemo,useRef,useState} from 'react';
import {apiFetch} from '../../lib/api';
import {attState,isActive,type Period} from '../../../../../packages/shared/src/periods';
import {SLOTS,type SlotCode} from '../../../../../packages/shared/src/roster';
import type {TeacherClass} from '../../../../../packages/shared/src/teacherCatalog';
import {useAutoClass} from '../../lib/useAutoClass';
import {Button} from '../../components/ui/button';
import './regular-attendance.css';

interface Student{id:string;fullName:string;periods:Period[]}
interface AttendanceSession{id:string;day:string;n:number;slot:SlotCode|'';periods:1|2;makeUpFor:string|null;absent:string[];unknown:string[];source:'web'|'import';savedAt:number}
interface AttendanceData{locked:boolean;students:Student[];sessions:AttendanceSession[]}
interface Props{classes:TeacherClass[]}
interface Supplement{studentId:string;from:string}
const todayVN=()=>new Date(Date.now()+7*60*60*1000).toISOString().slice(0,10);
const previousDay=(day:string)=>{const date=new Date(day+'T00:00:00Z');date.setUTCDate(date.getUTCDate()-1);return date.toISOString().slice(0,10);};
const displayDay=(day:string)=>day?`${day.slice(8,10)}/${day.slice(5,7)}`:'';
const emptyData:AttendanceData={locked:true,students:[],sessions:[]};

export default function AttendancePage({classes}:Props){
 const [day,setDay]=useState(todayVN()),[classId,setClassId]=useState(classes[0]?.id||''),[data,setData]=useState<AttendanceData|null>(null);
 const [selectedN,setSelectedN]=useState(0),[slot,setSlot]=useState<SlotCode|''>(''),[periods,setPeriods]=useState<1|2>(1);
 const [makeUpFor,setMakeUpFor]=useState<string|null>(null),[present,setPresent]=useState<Record<string,boolean>>({});
 const [off,setOff]=useState<string[]>([]),[supplement,setSupplement]=useState<Supplement[]>([]);
 const [error,setError]=useState(''),[autoError,setAutoError]=useState(''),[loading,setLoading]=useState(false),[saving,setSaving]=useState(false);
 const request=useRef<{payload:string;id:string}|null>(null),manualClass=useRef(false),selectedNRef=useRef(selectedN);
 selectedNRef.current=selectedN;
 const onAutoError=useCallback((message:string|null)=>setAutoError(message||''),[]);
 const autoClass=useAutoClass(onAutoError);
 const load=useCallback(async()=>{
  if(!classId){setData(emptyData);return;}
  setLoading(true);setError('');
  try{
   const response=await apiFetch<AttendanceData>(`/api/teacher/classes/${classId}/attendance`);setData(response);
   if(selectedNRef.current===0)setPresent(Object.fromEntries(response.students.map(student=>[student.id,isActive(student.periods,day)])));
  }
  catch(e){setData(null);setError(e instanceof Error?e.message:'Chưa tải được dữ liệu điểm danh.');}
  finally{setLoading(false);}
 },[classId,day]);
 useEffect(()=>{setData(null);setSelectedN(0);setSlot('');setPeriods(1);setMakeUpFor(null);setPresent({});setOff([]);setSupplement([]);request.current=null;void load();},[day,classId,load]);
 useEffect(()=>{if(!manualClass.current&&autoClass&&classes.some(value=>value.name===autoClass))setClassId(classes.find(value=>value.name===autoClass)!.id);},[autoClass,classes]);
 const sessions=useMemo(()=>data?.sessions.filter(value=>value.day===day).sort((a,b)=>a.n-b.n)||[],[data,day]);
 const selected=sessions.find(value=>value.n===selectedN)||null;
 const totalPeriods=sessions.reduce((sum,value)=>sum+value.periods,0);
 const rows=data?.students||[];

 function selectSession(session:AttendanceSession){
  setSelectedN(session.n);setSlot(session.slot);setPeriods(session.periods);setMakeUpFor(session.makeUpFor);
  const absent=new Set(session.absent),unknown=new Set(session.unknown);
  setPresent(Object.fromEntries(rows.map(student=>[student.id,isActive(student.periods,day)&&!absent.has(student.id)&&!unknown.has(student.id)])));
  setOff([]);setSupplement([]);request.current=null;setError('');
 }
 function startNew(){
  setSelectedN(0);setSlot('');setPeriods(1);setMakeUpFor(null);
  setPresent(Object.fromEntries(rows.map(student=>[student.id,isActive(student.periods,day)])));
  setOff([]);setSupplement([]);request.current=null;setError('');
 }
 function cell(student:Student,session:AttendanceSession){
  const state=attState(student.periods,session.day).state;
  if(state!=='on')return {value:'none',label:'–'};
  if(session.absent.includes(student.id))return {value:'absent',label:'v'};
  if(session.unknown.includes(student.id))return {value:'none',label:'–'};
  return {value:'present',label:'x'};
 }
 async function toggleLock(){
  if(!data||!classId)return;
  setSaving(true);setError('');
  try{await apiFetch(`/api/teacher/classes/${classId}`,{method:'PUT',body:JSON.stringify({locked:!data.locked})});setData({...data,locked:!data.locked});}
  catch(e){setError(e instanceof Error?e.message:'Chưa đổi được trạng thái khóa lớp.');}
  finally{setSaving(false);}
 }
 async function save(){
  if(!classId)return;
  const active=rows.filter(student=>isActive(student.periods,day));
  const absent=active.filter(student=>!present[student.id]&&!off.includes(student.id)).map(student=>student.id);
  const payload={day,n:selectedN,slot,periods,makeUpFor,absent,off,supplement};
  const fingerprint=JSON.stringify(payload);
  if(!request.current||request.current.payload!==fingerprint)request.current={payload:fingerprint,id:crypto.randomUUID()};
  setSaving(true);setError('');
  try{
   await apiFetch(`/api/teacher/classes/${classId}/attendance`,{method:'PUT',body:JSON.stringify({...payload,requestId:request.current.id})});
   request.current=null;setOff([]);setSupplement([]);await load();
  }catch(e){setError(e instanceof Error?e.message:'Chưa lưu được điểm danh.');}
  finally{setSaving(false);}
 }
 function leave(studentId:string){
  setOff(value=>value.includes(studentId)?value:[...value,studentId]);
  setPresent(value=>({...value,[studentId]:false}));
 }
 async function returnStudent(studentId:string){
  setSaving(true);setError('');
  try{await apiFetch(`/api/teacher/classes/${classId}/attendance/return`,{method:'POST',body:JSON.stringify({studentId,day})});await load();}
  catch(e){setError(e instanceof Error?e.message:'Chưa ghi nhận được ngày học lại.');}
  finally{setSaving(false);}
 }
 function addSupplement(studentId:string,from:string){
  setSupplement(value=>[...value.filter(item=>item.studentId!==studentId),{studentId,from}]);
 }
 async function deleteSession(){
  if(!selected)return;
  setSaving(true);setError('');
  try{await apiFetch(`/api/teacher/classes/${classId}/attendance/${selected.id}`,{method:'DELETE'});startNew();await load();}
  catch(e){setError(e instanceof Error?e.message:'Chưa xóa được buổi điểm danh.');}
  finally{setSaving(false);}
 }

 return <section className="regular-page regular-attendance">
  <div className="regular-toolbar">
   <label>Ngày<input aria-label="Ngày điểm danh" type="date" value={day} onChange={event=>setDay(event.target.value)}/></label>
   <label>Lớp<select aria-label="Lớp điểm danh" value={classId} onChange={event=>{manualClass.current=true;setClassId(event.target.value);}}>{classes.map(value=><option key={value.id} value={value.id}>{value.name}</option>)}</select></label>
   <label className="regular-lock"><input aria-label="Khóa danh sách" type="checkbox" checked={data?.locked??true} disabled={!data||saving} onChange={()=>void toggleLock()}/>Khóa danh sách</label>
  </div>
  {error&&<p role="alert" className="form-error">{error}</p>}
  {autoError&&<p role="alert" className="form-error">Chưa thể tự chọn lớp: {autoError}</p>}
  {loading&&!data&&<p role="status">Đang tải điểm danh…</p>}
  {data&&<div className="attendance-layout">
   <section className="attendance-history">
    <div className="attendance-summary"><strong>Số tiết lớp đã học: <span className="attendance-total">{totalPeriods} tiết</span></strong></div>
    <div className="attendance-table-wrap"><table className="attendance-table">
     <thead><tr><th className="attendance-number">STT</th><th className="attendance-name">Họ và tên</th>{sessions.map(session=><th key={session.id}><button className="attendance-session-title" type="button" onClick={()=>selectSession(session)} aria-label={`Sửa buổi ${session.n}, ${displayDay(session.day)}`}>
      {displayDay(session.day)}<small>{session.periods} tiết · {session.slot||'chưa chọn tiết'}</small>{session.makeUpFor&&<small>Bù {displayDay(session.makeUpFor)}</small>}
     </button></th>)}</tr></thead>
     <tbody>{rows.map((student,index)=><tr key={student.id}><td className="attendance-number">{index+1}</td><th scope="row" className="attendance-name">{student.fullName}</th>{sessions.map(session=>{const state=cell(student,session);return <td key={session.id} data-cell={state.value}>{state.label}</td>;})}</tr>)}</tbody>
    </table></div>
    <Button size="sm" variant="outline" onClick={startNew}>+ Buổi mới</Button>
   </section>
   <aside className="attendance-editor">
    <h2>{selected?`Sửa buổi ${selected.n}`:'Điểm danh buổi mới'}</h2>
    <div className="attendance-session-fields">
     <label>Số tiết<select aria-label="Số tiết" value={periods} onChange={event=>setPeriods(Number(event.target.value) as 1|2)}><option value={1}>1</option><option value={2}>2</option></select></label>
     <label>Tiết bắt đầu<select aria-label="Tiết bắt đầu" value={slot} onChange={event=>setSlot(event.target.value as SlotCode|'')}><option value="">-</option>{SLOTS.map(value=><option key={value} value={value}>{value}</option>)}</select></label>
     <label className="attendance-makeup-toggle"><input type="checkbox" aria-label="Buổi bù" checked={makeUpFor!==null} onChange={event=>setMakeUpFor(event.target.checked?previousDay(day):null)}/>Bù</label>
     {makeUpFor!==null&&<label>Bù cho ngày<input aria-label="Bù cho ngày" type="date" value={makeUpFor} max={day} onChange={event=>setMakeUpFor(event.target.value)}/></label>}
    </div>
    <div className="attendance-people">
     {rows.map(student=>{
      const state=attState(student.periods,day),isOff=off.includes(student.id),supplementValue=supplement.find(item=>item.studentId===student.id)?.from||day;
      return <div key={student.id} className="attendance-person">
       <div><strong>{student.fullName}</strong>{state.state==='off'&&<small>Nghỉ từ {displayDay(state.since)}</small>}{state.state==='pre'&&<small>Vào học {displayDay(state.since)}</small>}</div>
       {state.state==='on'?<label className="attendance-present"><input aria-label={`Có mặt ${student.fullName}`} type="checkbox" checked={!!present[student.id]&&!isOff} onChange={event=>setPresent(value=>({...value,[student.id]:event.target.checked}))}/>Có mặt</label>:
        state.state==='off'?<Button size="sm" variant="outline" disabled={saving} onClick={()=>void returnStudent(student.id)}>Học lại</Button>:
        <div className="attendance-supplement"><input aria-label={`Bổ sung từ ngày ${student.fullName}`} type="date" value={supplementValue} onChange={event=>addSupplement(student.id,event.target.value)}/><small>{supplement.some(item=>item.studentId===student.id)?'Bổ sung đã chọn':'Chưa vào học'}</small></div>}
       {state.state==='on'&&!makeUpFor&&<Button size="sm" variant="ghost" disabled={saving||isOff} onClick={()=>void leave(student.id)}>{isOff?'Đã chọn nghỉ':'Nghỉ học'}</Button>}
      </div>;
     })}
    </div>
    <div className="attendance-actions">
     <Button variant="outline" disabled={saving} onClick={()=>setPresent(Object.fromEntries(rows.filter(student=>isActive(student.periods,day)).map(student=>[student.id,true])))}>Tất cả có mặt</Button>
     {selected&&<Button variant="outline" disabled={saving} onClick={()=>void deleteSession()}>Xóa buổi này</Button>}
     <Button disabled={saving||!classId} onClick={()=>void save()}>{saving?'Đang lưu…':'Lưu điểm danh'}</Button>
    </div>
   </aside>
  </div>}
 </section>;
}
