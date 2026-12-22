import {useEffect,useMemo,useState} from 'react';
import {apiFetch} from '../../lib/api';
import type {TeacherClass} from '../../../../../packages/shared/src/teacherCatalog';
import {SLOTS} from '../../../../../packages/shared/src/roster';
import type {TimetableVersion} from '../../../../../packages/shared/src/timetable';
import {Button} from '../../components/ui/button';
import './regular-attendance.css';

const DAYS=[['1','Thứ Hai'],['2','Thứ Ba'],['3','Thứ Tư'],['4','Thứ Năm'],['5','Thứ Sáu']] as const;
interface VersionDraft extends TimetableVersion{draftKey:string}
const blankCells=():TimetableVersion['cells']=>({'1':Array(8).fill(''),'2':Array(8).fill(''),'3':Array(8).fill(''),'4':Array(8).fill(''),'5':Array(8).fill('')});
const nextDate=(day:string)=>{const date=new Date(day+'T00:00:00Z');date.setUTCDate(date.getUTCDate()+1);return date.toISOString().slice(0,10);};
const todayVN=()=>new Date(Date.now()+7*60*60*1000).toISOString().slice(0,10);

export default function TimetablePage({classes}:{classes:TeacherClass[]}){
 const [versions,setVersions]=useState<VersionDraft[]>([]),[selected,setSelected]=useState(''),[error,setError]=useState(''),[loading,setLoading]=useState(true),[saving,setSaving]=useState(false);
 useEffect(()=>{let active=true;void apiFetch<{versions:TimetableVersion[]}>('/api/teacher/timetable').then(result=>{if(active){const drafts=result.versions.map(value=>({...value,draftKey:crypto.randomUUID()}));setVersions(drafts);setSelected(drafts[0]?.draftKey||'');setError('');}}).catch(e=>{if(active)setError(e instanceof Error?e.message:'Chưa tải được thời khóa biểu.');}).finally(()=>{if(active)setLoading(false);});return()=>{active=false;};},[]);
 const selectedVersion=versions.find(version=>version.draftKey===selected)||null;
 const duplicateDate=useMemo(()=>new Set(versions.map(value=>value.from)).size!==versions.length,[versions]);
 function updateSelected(change:(version:VersionDraft)=>VersionDraft){
  setVersions(values=>values.map(value=>value.draftKey===selected?change(value):value));
 }
 function addCopy(){
  const source=selectedVersion||versions.at(-1),from=nextDate(source?.from||todayVN());
  const cells=source?Object.fromEntries(DAYS.map(([day])=>[day,[...(source.cells[day]||Array(8).fill(''))]])) as TimetableVersion['cells']:blankCells();
  const copy:VersionDraft={name:source?source.name+' (bản sao)':'Thời khóa biểu mới',from,cells,draftKey:crypto.randomUUID()};
  setVersions(values=>[...values,copy].sort((a,b)=>a.from.localeCompare(b.from)));setSelected(copy.draftKey);setError('');
 }
 function removeSelected(){
  if(!selectedVersion)return;
  const next=versions.filter(value=>value.draftKey!==selected);setVersions(next);setSelected(next[0]?.draftKey||'');setError('');
 }
 async function save(){
  if(duplicateDate){setError('Ngày bắt đầu áp dụng bị trùng.');return;}
  setSaving(true);setError('');
  try{await apiFetch('/api/teacher/timetable',{method:'PUT',body:JSON.stringify({versions:versions.map(({draftKey,...value})=>value)})});}
  catch(e){setError(e instanceof Error?e.message:'Chưa lưu được thời khóa biểu.');}
  finally{setSaving(false);}
 }
 return <section className="regular-page regular-config">
  <div className="regular-toolbar"><h2>Thời khóa biểu</h2><Button disabled={saving||loading} variant="outline" onClick={addCopy}>+ Phiên bản mới (sao chép)</Button></div>
  {error&&<p role="alert" className="form-error">{error}</p>}
  {loading?<p role="status">Đang tải thời khóa biểu…</p>:<div className="timetable-layout">
   <aside className="timetable-version-list"><h3>Phiên bản</h3>{versions.map(value=><button type="button" key={value.draftKey} aria-pressed={selected===value.draftKey} onClick={()=>setSelected(value.draftKey)}>{value.name}<small>Từ {value.from}</small></button>)}{!versions.length&&<p>Chưa có phiên bản.</p>}</aside>
   {selectedVersion&&<div className="timetable-editor">
    <div className="timetable-version-fields"><label>Tên phiên bản<input disabled={saving} aria-label="Tên phiên bản" value={selectedVersion.name} onChange={event=>updateSelected(value=>({...value,name:event.target.value}))}/></label><label>Ngày áp dụng<input disabled={saving} aria-label="Ngày áp dụng" type="date" value={selectedVersion.from} onChange={event=>{const from=event.target.value;updateSelected(value=>({...value,from}));}}/></label><Button disabled={saving||loading} variant="outline" onClick={removeSelected}>Xóa phiên bản</Button></div>
    <datalist id="teacher-classes">{classes.map(value=><option key={value.id} value={value.name}/>)}</datalist>
    <div className="timetable-grid-wrap"><table className="timetable-grid"><thead><tr><th>Tiết</th>{DAYS.map(([,label])=><th key={label}>{label}</th>)}</tr></thead><tbody>{SLOTS.map((slot,index)=><tr key={slot}><th>{slot}</th>{DAYS.map(([day])=><td key={day}><input disabled={saving} list="teacher-classes" aria-label={`${day} ${slot} lớp`} value={selectedVersion.cells[day]?.[index]||''} onChange={event=>updateSelected(value=>({...value,cells:{...value.cells,[day]:(value.cells[day]||Array(8).fill('')).map((cell,i)=>i===index?event.target.value:cell)}}))}/></td>)}</tr>)}</tbody></table></div>
   </div>}
  </div>}
  <div className="regular-save"><Button disabled={saving||loading} onClick={()=>void save()}>{saving?'Đang lưu…':'Lưu thời khóa biểu'}</Button></div>
 </section>;
}
