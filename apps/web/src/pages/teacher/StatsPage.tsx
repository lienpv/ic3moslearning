import {useEffect,useMemo,useState} from 'react';
import {CalendarRange,Printer,Save} from 'lucide-react';
import {Button} from '../../components/ui/button';
import {apiFetch} from '../../lib/api';
import type {TeacherCatalog} from '../../../../../packages/shared/src/teacherCatalog';
import {teachingGrid,headcountReport,TeachingGrid,HeadcountReport} from '../../../../../packages/shared/src/stats';
import type {TimetableVersion} from '../../../../../packages/shared/src/timetable';
import {SLOTS} from '../../../../../packages/shared/src/roster';
import {printPage} from '../../lib/printPage';
import './stats.css';

interface TeachingSource{month:string;today:string;sessions:{day:string;className:string;slot:''|'S1'|'S2'|'S3'|'S4'|'S5'|'C1'|'C2'|'C3';periods:1|2;makeUp:boolean}[];versions:TimetableVersion[];assume:boolean}
interface HeadcountSource{month:string;classes:{id:string;name:string;students:{periods:{from:string|null;off:string|null}[]}[]}[];notes:Record<string,string>}
function currentMonth(){return new Date(Date.now()+7*60*60*1000).toISOString().slice(0,7);}

export default function StatsPage({catalog,view}:{catalog:TeacherCatalog;view?:'teaching'|'headcount'}){
 const [month,setMonth]=useState(currentMonth()),[assume,setAssume]=useState(false);
 const [teachingSource,setTeachingSource]=useState<TeachingSource|null>(null),[headcountSource,setHeadcountSource]=useState<HeadcountSource|null>(null);
 const [error,setError]=useState(''),[saving,setSaving]=useState(false),[notes,setNotes]=useState<Record<string,string>>({});
 useEffect(()=>{
  let active=true;setTeachingSource(null);setHeadcountSource(null);setNotes({});setError('');
  void Promise.all([
   apiFetch<TeachingSource>(`/api/teacher/stats/teaching/source?month=${encodeURIComponent(month)}`),
   apiFetch<HeadcountSource>(`/api/teacher/stats/headcount/source?month=${encodeURIComponent(month)}`)
  ]).then(([teaching,headcount])=>{if(!active)return;setTeachingSource(teaching);setHeadcountSource(headcount);setNotes(headcount.notes||{});setError('');}).catch(e=>{if(active)setError(e instanceof Error?e.message:'Chưa tải được thống kê.');});
  return()=>{active=false;};
 },[month]);
 const teaching:TeachingGrid|null=useMemo(()=>teachingSource?teachingGrid({...teachingSource,assume}):null,[teachingSource,assume]);
 const headcount:HeadcountReport|null=useMemo(()=>headcountSource?headcountReport({...headcountSource,notes}):null,[headcountSource,notes]);
 async function saveNote(classId:string){
  setSaving(true);setError('');
  try{await apiFetch('/api/teacher/stats/headcount-note',{method:'PUT',body:JSON.stringify({classId,month,note:notes[classId]||''})});}catch(e){setError(e instanceof Error?e.message:'Chưa lưu được ghi chú.');}finally{setSaving(false);}
 }
 return <div className="stats-page">
  <div className="stats-toolbar">
   <div className="teacher-filters stats-filters">
   <label><CalendarRange size={16}/><input aria-label="Tháng thống kê" type="month" value={month} onChange={e=>setMonth(e.target.value)}/></label>
   {view!=='headcount'&&<label className="stats-assume"><input type="checkbox" checked={assume} onChange={e=>setAssume(e.target.checked)}/>Giả định lịch từ hôm nay</label>}
   </div>
   <Button variant="outline" onClick={()=>printPage('Thống kê '+month)} disabled={!teaching||!headcount}><Printer size={16}/>Xuất PDF</Button>
  </div>
  {error&&<p role="alert" className="form-error">{error}</p>}
  {!teaching||!headcount?<p role="status">Đang tải thống kê…</p>:<div data-print-area>
   {view!=='headcount'&&<section className="stats-panel"> <div className="results-panel-head"><div><p>SỐ TIẾT DẠY</p><h2>{teaching.monthTotal} tiết trong tháng</h2></div></div><div className="teaching-grid-wrap"><table className="teaching-grid"><caption>Số tiết theo ngày</caption><thead><tr><th>Ngày</th>{SLOTS.map(slot=><th key={slot}>{slot}</th>)}<th>Tổng ngày</th></tr></thead><tbody>{teaching.weeks.flatMap(week=>week.days).map(day=><tr key={day.date}><td><b>{day.date.slice(8,10)}</b><small>{day.date.slice(5,7)}</small></td>{day.cells.map((cell,index)=><td key={index} className={cell?(cell.makeUp?'makeup':'filled'):''}>{cell?.className||'—'}{cell?.makeUp&&<small className="makeup-label">Bù</small>}</td>)}<td><b>{day.total}</b></td></tr>)}</tbody></table></div><div className="teaching-totals"><h3>Số tiết theo tuần</h3>{teaching.weeks.map(week=><div key={week.days[0].date}><span>{week.days[0].date.slice(8,10)}/{week.days[0].date.slice(5,7)} – {week.days.at(-1)!.date.slice(8,10)}/{week.days.at(-1)!.date.slice(5,7)}</span><b>{week.total}</b></div>)}<div><span>Số tiết theo tháng</span><b>{teaching.monthTotal}</b></div></div></section>}
   {view!=='teaching'&&<section className="stats-panel"><div className="results-panel-head"><div><p>SỐ LƯỢNG HỌC SINH</p><h2>{headcount.total.initial} → {headcount.total.current} học sinh</h2></div></div><div className="headcount-grid">{headcount.rows.map(row=>{const trend=row.delta>0?'up':row.delta<0?'down':'zero';return <article key={row.classId} data-trend={trend}><header><div><b>{row.className}</b><span>{row.initial} đầu tháng → {row.current} cuối tháng</span></div><strong>{row.delta>0?'+':''}{row.delta}</strong></header>{row.reasons.length>0&&<p className="headcount-reasons">{row.reasons.join(' · ')}</p>}<label>Ghi chú tháng<textarea aria-label={'Ghi chú '+row.className} value={notes[row.classId]||''} maxLength={1000} onChange={e=>setNotes(value=>({...value,[row.classId]:e.target.value}))}/></label><Button size="sm" variant="outline" disabled={saving} onClick={()=>void saveNote(row.classId)}><Save size={15}/>Lưu ghi chú</Button></article>;})}</div></section>}
  </div>}
 </div>;
}
