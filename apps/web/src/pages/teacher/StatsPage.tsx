import {useEffect,useMemo,useState} from 'react';
import {Download,Save} from 'lucide-react';
import {Button} from '../../components/ui/button';
import {apiFetch} from '../../lib/api';
import {useTeacherCache} from '../../lib/teacherCache';
import type {TeacherCatalog} from '../../../../../packages/shared/src/teacherCatalog';
import {teachingGrid,headcountReport,TeachingGrid,HeadcountReport} from '../../../../../packages/shared/src/stats';
import type {TimetableVersion} from '../../../../../packages/shared/src/timetable';
import {SLOTS} from '../../../../../packages/shared/src/roster';
import {printPage} from '../../lib/printPage';
import {exportStatsExcel,formatDateVN,formatMonthVN,weekdayVN} from '../../lib/exportTeachingExcel';
import './stats.css';

interface TeachingSource{month:string;today:string;sessions:{day:string;className:string;slot:''|'S1'|'S2'|'S3'|'S4'|'S5'|'C1'|'C2'|'C3';periods:1|2;makeUp:boolean}[];versions:TimetableVersion[];assume:boolean}
interface HeadcountSource{month:string;classes:{id:string;name:string;students:{periods:{from:string|null;off:string|null}[]}[]}[];notes:Record<string,string>}

function currentMonth(){
 return new Date(Date.now()+7*60*60*1000).toISOString().slice(0,7);
}

export default function StatsPage({view}:{catalog:TeacherCatalog;view?:'teaching'|'headcount'}){
 const cache=useTeacherCache();
 const [month,setMonth]=useState(currentMonth());
 const [assume,setAssume]=useState(false);
 const [reloadKey,setReloadKey]=useState(0);
 const [teachingSource,setTeachingSource]=useState<TeachingSource|null>(()=>cache?.get<TeachingSource>(`stats:teaching:${currentMonth()}`)?.data??null);
 const [headcountSource,setHeadcountSource]=useState<HeadcountSource|null>(()=>cache?.get<HeadcountSource>(`stats:headcount:${currentMonth()}`)?.data??null);
 const [loading,setLoading]=useState(true);
 const [exporting,setExporting]=useState(false);
 const [error,setError]=useState('');
 const [saving,setSaving]=useState(false);
 const [notes,setNotes]=useState<Record<string,string>>(()=>cache?.get<HeadcountSource>(`stats:headcount:${currentMonth()}`)?.data?.notes||{});

 const needTeaching=view!=='headcount';
 const needHeadcount=view!=='teaching';

 useEffect(()=>{
  let active=true;
  const cachedTeaching=needTeaching?cache?.get<TeachingSource>(`stats:teaching:${month}`):undefined;
  const cachedHeadcount=needHeadcount?cache?.get<HeadcountSource>(`stats:headcount:${month}`):undefined;
  const hasCached=(!needTeaching||Boolean(cachedTeaching))&&(!needHeadcount||Boolean(cachedHeadcount));
  setLoading(!hasCached);
  setTeachingSource(cachedTeaching?cachedTeaching.data:null);
  setHeadcountSource(cachedHeadcount?cachedHeadcount.data:null);
  setNotes(cachedHeadcount?cachedHeadcount.data.notes||{}:{});
  setError('');

  const tasks:Promise<void>[]=[];
  if(needTeaching){
   tasks.push(
    apiFetch<TeachingSource>(`/api/teacher/stats/teaching/source?month=${encodeURIComponent(month)}`)
     .then(data=>{cache?.set(`stats:teaching:${month}`,data);if(active)setTeachingSource(data);}),
   );
  }
  if(needHeadcount){
   tasks.push(
    apiFetch<HeadcountSource>(`/api/teacher/stats/headcount/source?month=${encodeURIComponent(month)}`)
     .then(data=>{cache?.set(`stats:headcount:${month}`,data);if(active){setHeadcountSource(data);setNotes(data.notes||{});}}),
   );
  }

  void Promise.all(tasks)
   .catch(e=>{if(active)setError(e instanceof Error?e.message:'Chưa tải được thống kê.');})
   .finally(()=>{if(active)setLoading(false);});

  return()=>{active=false;};
 },[month,needTeaching,needHeadcount,reloadKey,cache]);

 const teaching:TeachingGrid|null=useMemo(
  ()=>teachingSource?teachingGrid({...teachingSource,assume}):null,
  [teachingSource,assume],
 );

 const headcount:HeadcountReport|null=useMemo(
  ()=>headcountSource?headcountReport({...headcountSource,notes}):null,
  [headcountSource,notes],
 );

 const ready=(!needTeaching||Boolean(teaching))&&(!needHeadcount||Boolean(headcount));
 const totalDays=teaching?teaching.weeks.reduce((sum,week)=>sum+week.days.length,0):0;

 async function handleExportExcel(){
  if(!ready||exporting)return;
  setExporting(true);
  setError('');
  try{
   await exportStatsExcel({month,teaching,headcount,view});
  }catch(e){
   setError(e instanceof Error?e.message:'Chưa xuất được file Excel.');
  }finally{
   setExporting(false);
  }
 }

 async function saveNote(classId:string){
  setSaving(true);
  setError('');
  try{
   await apiFetch('/api/teacher/stats/headcount-note',{method:'PUT',body:JSON.stringify({classId,month,note:notes[classId]||''})});
   cache?.invalidate(`stats:headcount:${month}`);
  }catch(e){
   setError(e instanceof Error?e.message:'Chưa lưu được ghi chú.');
  }finally{
   setSaving(false);
  }
 }

 return (
  <div className="stats-page">
   <div className="stats-toolbar-card">
    <div className="stats-toolbar-left">
     <label className="stats-month-field">
      <span>Tháng</span>
      <input aria-label="Tháng thống kê" type="month" value={month} onChange={e=>setMonth(e.target.value)}/>
     </label>
     <Button type="button" size="sm" disabled={loading} onClick={()=>setReloadKey(k=>k+1)}>Xem</Button>
     {needTeaching&&(
      <label className="stats-assume">
       <input type="checkbox" checked={assume} onChange={e=>setAssume(e.target.checked)}/>
       Giả định cho cả tháng
      </label>
     )}
    </div>
    <div className="stats-toolbar-right">
     <Button variant="outline" size="sm" disabled={loading||exporting||!ready} onClick={()=>void handleExportExcel()}>
      <Download size={15}/>Xuất Excel
     </Button>
     <Button variant="outline" size="sm" disabled={loading||!ready} onClick={()=>printPage('Thống kê '+month)}>
      <Download size={15}/>Xuất PDF
     </Button>
    </div>
   </div>

   <section className="stats-panel stats-card">
    {error&&<p role="alert" className="form-error stats-error">{error}</p>}

    {!ready?(
     loading?<p role="status" className="stats-loading">Đang tải thống kê…</p>:null
    ):(
     <div data-print-area className="stats-print-body">
      {needTeaching&&teaching&&(
       <div className="teaching-matrix-section">
        <h2 className="teaching-matrix-title">
         Tháng {formatMonthVN(month)} — Tổng {teaching.monthTotal} tiết
        </h2>
        <div className="teaching-matrix-wrap">
         <table className="teaching-matrix">
          <thead>
           <tr>
            <th rowSpan={2} className="matrix-sticky matrix-corner">Tiết</th>
            {teaching.weeks.map((week,wIndex)=>(
             <th
              key={week.days[0]?.date||wIndex}
              colSpan={week.days.length}
              className={'matrix-week-head'+(wIndex>0?' matrix-week-start':'')}
             >
              Tuần {wIndex+1}
             </th>
            ))}
           </tr>
           <tr>
            {teaching.weeks.flatMap((week,wIndex)=>
             week.days.map((day,dIndex)=>(
              <th
               key={day.date}
               className={'matrix-day-head'+(wIndex>0&&dIndex===0?' matrix-week-start':'')}
              >
               <span>{weekdayVN(day.date)}</span>
               <small>{formatDateVN(day.date)}</small>
              </th>
             )),
            )}
           </tr>
          </thead>
          <tbody>
           {SLOTS.map((slot,slotIndex)=>(
            <tr key={slot}>
             <th scope="row" className="matrix-sticky matrix-slot-label" title={slot}>
              Tiết {slotIndex+1}
             </th>
             {teaching.weeks.flatMap((week,wIndex)=>
              week.days.map((day,dIndex)=>{
               const cell=day.cells[slotIndex];
               return (
                <td
                 key={day.date}
                 className={
                  'matrix-cell'+
                  (wIndex>0&&dIndex===0?' matrix-week-start':'')+
                  (cell?.makeUp?' is-makeup':'')
                 }
                >
                 {cell&&(
                  <span className="matrix-cell-content">
                   <span>{cell.className}</span>
                   {cell.makeUp&&<span className="makeup-badge">Bù</span>}
                  </span>
                 )}
                </td>
               );
              }),
             )}
            </tr>
           ))}
          </tbody>
          <tfoot>
           <tr className="matrix-sum-row">
            <th scope="row" className="matrix-sticky matrix-sum-label">Số tiết (Ngày)</th>
            {teaching.weeks.flatMap((week,wIndex)=>
             week.days.map((day,dIndex)=>(
              <td
               key={day.date}
               className={'matrix-sum-day'+(wIndex>0&&dIndex===0?' matrix-week-start':'')}
              >
               {day.total>0?day.total:''}
              </td>
             )),
            )}
           </tr>
           <tr className="matrix-sum-row">
            <th scope="row" className="matrix-sticky matrix-sum-label">Số tiết (Tuần)</th>
            {teaching.weeks.map((week,wIndex)=>(
             <td
              key={week.days[0]?.date||wIndex}
              colSpan={week.days.length}
              className={'matrix-sum-week'+(wIndex>0?' matrix-week-start':'')}
             >
              {week.total>0?week.total:''}
             </td>
            ))}
           </tr>
           <tr className="matrix-sum-row matrix-sum-month-row">
            <th scope="row" className="matrix-sticky matrix-sum-label">Số tiết (Tháng)</th>
            <td colSpan={Math.max(1,totalDays)} className="matrix-sum-month">
             {teaching.monthTotal}
            </td>
           </tr>
          </tfoot>
         </table>
        </div>
       </div>
      )}

      {needHeadcount&&headcount&&(
       <section className={'stats-headcount-section'+(needTeaching?' is-stacked':'')}>
        <div className="results-panel-head">
         <div>
          <p>SỐ LƯỢNG HỌC SINH</p>
          <h2>{headcount.total.initial} → {headcount.total.current} học sinh</h2>
         </div>
        </div>
        <div className="headcount-grid">
         {headcount.rows.map(row=>{
          const trend=row.delta>0?'up':row.delta<0?'down':'zero';
          return (
           <article key={row.classId} data-trend={trend}>
            <header>
             <div>
              <b>{row.className}</b>
              <span>{row.initial} đầu tháng → {row.current} cuối tháng</span>
             </div>
             <strong>{row.delta>0?'+':''}{row.delta}</strong>
            </header>
            {row.reasons.length>0&&<p className="headcount-reasons">{row.reasons.join(' · ')}</p>}
            <label>
             Ghi chú tháng
             <textarea
              aria-label={'Ghi chú '+row.className}
              value={notes[row.classId]||''}
              maxLength={1000}
              onChange={e=>setNotes(value=>({...value,[row.classId]:e.target.value}))}
             />
            </label>
            <Button size="sm" variant="outline" disabled={saving} onClick={()=>void saveNote(row.classId)}>
             <Save size={15}/>Lưu ghi chú
            </Button>
           </article>
          );
         })}
        </div>
       </section>
      )}
     </div>
    )}
   </section>
  </div>
 );
}
