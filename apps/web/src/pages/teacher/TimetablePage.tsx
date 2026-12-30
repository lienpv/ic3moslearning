import {useEffect,useMemo,useRef,useState,type ChangeEvent,type ClipboardEvent,type KeyboardEvent} from 'react';
import {Copy,Download,Plus,Trash2,Upload} from 'lucide-react';
import {apiFetch} from '../../lib/api';
import {useTeacherCache} from '../../lib/teacherCache';
import {sortClasses} from '../../../../../packages/shared/src/students';
import {formatClassOptionLabel,type TeacherClass} from '../../../../../packages/shared/src/teacherCatalog';
import {SLOTS} from '../../../../../packages/shared/src/roster';
import {versionFor,type TimetableVersion} from '../../../../../packages/shared/src/timetable';
import {
 TIMETABLE_DAYS,
 applyGridPaste,
 blankTimetableCells,
 exportTimetableExcel,
 importTimetableExcelFile,
} from '../../lib/timetableExcel';
import {Button} from '../../components/ui/button';
import './regular-attendance.css';

interface VersionDraft extends TimetableVersion{draftKey:string}

const nextDate=(day:string)=>{
 const date=new Date(day+'T00:00:00Z');
 date.setUTCDate(date.getUTCDate()+1);
 return date.toISOString().slice(0,10);
};

const prevDate=(day:string)=>{
 if(!/^\d{4}-\d{2}-\d{2}$/.test(day))return '';
 const date=new Date(day+'T00:00:00Z');
 date.setUTCDate(date.getUTCDate()-1);
 return date.toISOString().slice(0,10);
};

const formatDateVN=(day:string)=>{
 const match=/^(\d{4})-(\d{2})-(\d{2})$/.exec(day);
 return match?`${match[3]}/${match[2]}/${match[1]}`:day;
};

const todayVN=()=>new Date(Date.now()+7*60*60*1000).toISOString().slice(0,10);

function todayWeekdayVN():'1'|'2'|'3'|'4'|'5'|null{
 const day=new Date(Date.now()+7*60*60*1000).getUTCDay();
 return day>=1&&day<=5?String(day) as '1'|'2'|'3'|'4'|'5':null;
}

function countVersionPeriods(version:TimetableVersion):number{
 return TIMETABLE_DAYS.reduce(
  (sum,[day])=>sum+(version.cells[day]||[]).filter(cell=>cell.trim()).length,
  0,
 );
}

function countDayPeriods(version:TimetableVersion,day:'1'|'2'|'3'|'4'|'5'):number{
 return (version.cells[day]||[]).filter(cell=>cell.trim()).length;
}

export default function TimetablePage({classes}:{classes:TeacherClass[]}){
 const cache=useTeacherCache();
 const fileInput=useRef<HTMLInputElement>(null);
 const [versions,setVersions]=useState<VersionDraft[]>([]);
 const [selected,setSelected]=useState('');
 const [error,setError]=useState('');
 const [notice,setNotice]=useState('');
 const [dirty,setDirty]=useState(false);
 const [loading,setLoading]=useState(true);
 const [saving,setSaving]=useState(false);

 const today=todayVN();
 const todayWeekday=todayWeekdayVN();

 useEffect(()=>{
  let active=true;
  void apiFetch<{versions:TimetableVersion[]}>('/api/teacher/timetable')
   .then(result=>{
    if(!active)return;
    const sorted=[...(result.versions||[])].sort((a,b)=>a.from.localeCompare(b.from));
    const drafts=sorted.map(value=>({...value,draftKey:crypto.randomUUID()}));
    setVersions(drafts);
    const activeVersion=versionFor(drafts,todayVN()) as VersionDraft|null;
    setSelected(activeVersion?.draftKey||drafts[0]?.draftKey||'');
    setError('');
    setDirty(false);
   })
   .catch(e=>{
    if(active)setError(e instanceof Error?e.message:'Chưa tải được thời khóa biểu.');
   })
   .finally(()=>{
    if(active)setLoading(false);
   });
  return()=>{active=false;};
 },[]);

 const sortedVersions=useMemo(
  ()=>[...versions].sort((a,b)=>a.from.localeCompare(b.from)),
  [versions],
 );

 const activeKey=useMemo(()=>{
  const match=versionFor(sortedVersions,today) as VersionDraft|null;
  return match?match.draftKey:null;
 },[sortedVersions,today]);

 const fromCounts=useMemo(()=>{
  const map=new Map<string,number>();
  for(const item of versions){
   map.set(item.from,(map.get(item.from)||0)+1);
  }
  return map;
 },[versions]);

 const duplicateDate=useMemo(
  ()=>Array.from(fromCounts.values()).some(count=>count>1),
  [fromCounts],
 );

 const selectedIndex=sortedVersions.findIndex(v=>v.draftKey===selected);
 const selectedVersion=selectedIndex>=0?sortedVersions[selectedIndex]:null;
 const selectedNext=selectedIndex>=0?sortedVersions[selectedIndex+1]||null:null;

 function updateSelected(change:(version:VersionDraft)=>VersionDraft){
  setVersions(values=>values.map(value=>value.draftKey===selected?change(value):value));
  setDirty(true);
  setNotice('');
 }

 function addCopy(){
  const source=selectedVersion||sortedVersions.at(-1);
  const from=nextDate(source?.from||today);
  const cells=source
   ?Object.fromEntries(TIMETABLE_DAYS.map(([day])=>[day,[...(source.cells[day]||Array(8).fill(''))]])) as TimetableVersion['cells']
   :blankTimetableCells();
  const copy:VersionDraft={
   name:source?`${source.name} (bản sao)`:'Thời khóa biểu mới',
   from,
   cells,
   draftKey:crypto.randomUUID(),
  };
  setVersions(values=>[...values,copy].sort((a,b)=>a.from.localeCompare(b.from)));
  setSelected(copy.draftKey);
  setError('');
  setNotice('');
  setDirty(true);
 }

 function addBlank(){
  const last=sortedVersions.at(-1);
  const from=last&&last.from>=today?nextDate(last.from):today;
  const fresh:VersionDraft={
   name:`Đợt áp dụng ${formatDateVN(from)}`,
   from,
   cells:blankTimetableCells(),
   draftKey:crypto.randomUUID(),
  };
  setVersions(values=>[...values,fresh].sort((a,b)=>a.from.localeCompare(b.from)));
  setSelected(fresh.draftKey);
  setError('');
  setNotice('');
  setDirty(true);
 }

 function removeSelected(){
  if(!selectedVersion)return;
  const next=sortedVersions.filter(value=>value.draftKey!==selected);
  setVersions(next);
  setSelected(next[0]?.draftKey||'');
  setError('');
  setNotice('');
  setDirty(true);
 }

 function handlePaste(event:ClipboardEvent<HTMLInputElement>,dayIndex:number,slotIndex:number){
  const text=event.clipboardData?.getData('text/plain')||'';
  if(!text.includes('\t')&&!text.includes('\n'))return;
  event.preventDefault();
  updateSelected(version=>({
   ...version,
   cells:applyGridPaste(version.cells,dayIndex,slotIndex,text),
  }));
  setNotice('Đã dán dữ liệu từ Excel. Bấm Lưu thời khóa biểu để ghi nhận.');
 }

 function handleKeyDown(event:KeyboardEvent<HTMLInputElement>,dayIndex:number,slotIndex:number){
  let targetSlot=slotIndex;
  if(event.key==='Enter'||event.key==='ArrowDown')targetSlot=slotIndex+1;
  else if(event.key==='ArrowUp')targetSlot=slotIndex-1;
  else return;
  if(targetSlot<0||targetSlot>=SLOTS.length)return;
  event.preventDefault();
  const nextInput=document.querySelector<HTMLInputElement>(`[data-tt-cell="${dayIndex}-${targetSlot}"]`);
  nextInput?.focus();
 }

 async function handleImportExcel(event:ChangeEvent<HTMLInputElement>){
  const file=event.target.files?.[0];
  event.target.value='';
  if(!file)return;
  setError('');
  setNotice('');
  try{
   const result=await importTimetableExcelFile(file);
   if('error' in result){
    setError(result.error);
    return;
   }
   if(selectedVersion){
    updateSelected(version=>({...version,cells:result.cells}));
   }else{
    const fresh:VersionDraft={
     name:`Đợt áp dụng ${formatDateVN(today)}`,
     from:today,
     cells:result.cells,
     draftKey:crypto.randomUUID(),
    };
    setVersions([fresh]);
    setSelected(fresh.draftKey);
    setDirty(true);
   }
   setNotice(`Đã nhập ${result.filledCount} tiết từ file Excel. Bấm Lưu thời khóa biểu để ghi nhận.`);
  }catch(e){
   setError(e instanceof Error?e.message:'Chưa đọc được file Excel thời khóa biểu.');
  }
 }

 async function handleExportExcel(){
  setError('');
  try{
   await exportTimetableExcel(selectedVersion);
  }catch(e){
   setError(e instanceof Error?e.message:'Chưa xuất được file Excel.');
  }
 }

 async function save(){
  if(duplicateDate){
   setError('Ngày bắt đầu áp dụng bị trùng.');
   return;
  }
  setSaving(true);
  setError('');
  setNotice('');
  try{
   const payload=sortedVersions.map(({draftKey,...value})=>value);
   await apiFetch('/api/teacher/timetable',{method:'PUT',body:JSON.stringify({versions:payload})});
   cache?.invalidate('autoClass:');
   cache?.invalidate('stats:teaching:');
   setDirty(false);
   setNotice('Đã lưu thời khóa biểu.');
  }catch(e){
   setError(e instanceof Error?e.message:'Chưa lưu được thời khóa biểu.');
  }finally{
   setSaving(false);
  }
 }

 const selectedRangeText=selectedVersion
  ?`Từ ${formatDateVN(selectedVersion.from)}${
   selectedNext?.from
    ?` → ${formatDateVN(prevDate(selectedNext.from))}`
    :selectedVersion.draftKey===activeKey?' → Hiện tại':''
  }`
  :'';

 const highlightToday=Boolean(
  todayWeekday&&selectedVersion&&(selectedVersion.draftKey===activeKey||sortedVersions.length===1),
 );

 return (
  <section className="regular-page regular-config">
   <div className="regular-toolbar timetable-toolbar">
    <div className="timetable-toolbar-actions">
     <Button disabled={saving||loading} variant="outline" onClick={addCopy}>
      <Copy size={15}/>+ Phiên bản mới (sao chép)
     </Button>
     <Button disabled={saving||loading} variant="outline" onClick={addBlank}>
      <Plus size={15}/>Đợt mới (trống)
     </Button>
    </div>
   </div>

   <input
    ref={fileInput}
    type="file"
    accept=".xlsx"
    aria-label="Nhập file Excel thời khóa biểu"
    style={{display:'none'}}
    onChange={e=>void handleImportExcel(e)}
   />

   {error&&<p role="alert" className="form-error">{error}</p>}
   {notice&&<p role="status" className="timetable-notice">{notice}</p>}

   {loading?(
    <p role="status">Đang tải thời khóa biểu…</p>
   ):(
    <div className="timetable-layout">
     <aside className="timetable-version-list">
      <h3>Các đợt áp dụng ({sortedVersions.length})</h3>
      <p className="timetable-version-note">Mỗi năm học có thể tạo nhiều lần đổi thời khóa biểu theo ngày bắt đầu áp dụng.</p>
      {sortedVersions.map((value,index)=>{
       const next=sortedVersions[index+1];
       const isCurrent=value.draftKey===activeKey;
       const isUpcoming=value.from>today;
       const statusLabel=isCurrent?'Đang áp dụng':isUpcoming?'Sắp áp dụng':'Đã qua';
       const statusClass=isCurrent?'is-active':isUpcoming?'is-upcoming':'is-past';
       const isDup=(fromCounts.get(value.from)||0)>1;
       const rangeLabel=`Từ ${formatDateVN(value.from)}${
        next?.from?` → ${formatDateVN(prevDate(next.from))}`:isCurrent?' → Hiện tại':''
       }`;
       return (
        <button
         type="button"
         key={value.draftKey}
         className="timetable-version-item"
         aria-pressed={selected===value.draftKey}
         onClick={()=>setSelected(value.draftKey)}
        >
         <div className="tt-version-head">
          <span className="tt-version-name">{value.name||'Chưa đặt tên'}</span>
          <span className={`tt-badge ${statusClass}`}>{statusLabel}</span>
         </div>
         <small>{rangeLabel}</small>
         <div className="tt-version-meta">
          <span>{countVersionPeriods(value)} tiết/tuần</span>
          {isDup&&<span className="tt-dup-tag">Trùng ngày áp dụng</span>}
         </div>
        </button>
       );
      })}
      {!sortedVersions.length&&<p className="timetable-version-empty">Chưa có đợt áp dụng nào.</p>}
     </aside>

     {selectedVersion?(
      <div className="timetable-editor">
       <div className="timetable-version-fields">
        <label>
         Tên phiên bản
         <input
          disabled={saving}
          aria-label="Tên phiên bản"
          value={selectedVersion.name}
          onChange={event=>updateSelected(value=>({...value,name:event.target.value}))}
         />
        </label>
        <label>
         Ngày áp dụng
         <input
          disabled={saving}
          aria-label="Ngày áp dụng"
          type="date"
          value={selectedVersion.from}
          onChange={event=>{
           const from=event.target.value;
           updateSelected(value=>({...value,from}));
          }}
         />
        </label>
        <div className="tt-range-pill">{selectedRangeText}</div>
        <div className="tt-editor-tools">
         <Button type="button" variant="outline" size="sm" disabled={saving||loading} onClick={()=>fileInput.current?.click()}>
          <Upload size={15}/>Nhập Excel
         </Button>
         <Button type="button" variant="outline" size="sm" disabled={saving||loading} onClick={()=>void handleExportExcel()}>
          <Download size={15}/>Xuất / Tải mẫu Excel
         </Button>
         <Button type="button" variant="ghost" size="sm" disabled={saving||loading} onClick={removeSelected}>
          <Trash2 size={15}/>Xóa phiên bản
         </Button>
        </div>
       </div>

       <datalist id="teacher-classes">
        {sortClasses(classes).map(value=><option key={value.id} value={formatClassOptionLabel(value,classes)}/>)}
       </datalist>

       <div className="timetable-excel-wrap">
        <table className="timetable-excel-grid">
         <thead>
          <tr>
           <th className="tt-slot-col">Tiết</th>
           {TIMETABLE_DAYS.map(([day,label])=>(
            <th key={day} className={'tt-day-col'+(highlightToday&&day===todayWeekday?' is-today':'')}>
             {label}
            </th>
           ))}
          </tr>
         </thead>
         <tbody>
          {SLOTS.map((slot,slotIndex)=>(
           <tr key={slot} className={slot==='C1'?'tt-afternoon-start':undefined}>
            <th scope="row" className="tt-slot-cell">{slot}</th>
            {TIMETABLE_DAYS.map(([day],dayIndex)=>(
             <td key={day} className={'tt-grid-cell'+(highlightToday&&day===todayWeekday?' is-today':'')}>
              <input
               data-tt-cell={`${dayIndex}-${slotIndex}`}
               className="tt-cell-input"
               disabled={saving}
               list="teacher-classes"
               aria-label={`${day} ${slot} lớp`}
               value={selectedVersion.cells[day]?.[slotIndex]||''}
               onChange={event=>updateSelected(value=>({
                ...value,
                cells:{
                 ...value.cells,
                 [day]:(value.cells[day]||Array(8).fill('')).map((cell,i)=>i===slotIndex?event.target.value:cell),
                },
               }))}
               onPaste={event=>handlePaste(event,dayIndex,slotIndex)}
               onKeyDown={event=>handleKeyDown(event,dayIndex,slotIndex)}
              />
             </td>
            ))}
           </tr>
          ))}
         </tbody>
         <tfoot>
          <tr>
           <th scope="row" className="tt-sum-label">Số tiết</th>
           {TIMETABLE_DAYS.map(([day])=>{
            const total=countDayPeriods(selectedVersion,day);
            return <td key={day} className={highlightToday&&day===todayWeekday?'is-today':undefined}>{total>0?total:''}</td>;
           })}
          </tr>
         </tfoot>
        </table>
       </div>

       <div className="timetable-editor-foot">
        <div className="timetable-tip-group">
         <span className="timetable-tip">Mẹo: Dán trực tiếp (Ctrl+V) vùng ô từ Excel hoặc bấm Nhập Excel theo đúng mẫu S1–C3.</span>
         {dirty&&<span className="tt-dirty-pill">Chưa lưu thay đổi</span>}
        </div>
        <Button disabled={saving||loading} onClick={()=>void save()}>
         {saving?'Đang lưu…':'Lưu thời khóa biểu'}
        </Button>
       </div>
      </div>
     ):(
      <div className="timetable-editor timetable-empty-state">
       <h3>Chưa có thời khóa biểu</h3>
       <p>Tạo đợt áp dụng mới hoặc nhập trực tiếp từ file Excel theo mẫu S1–C3.</p>
       <div className="timetable-empty-actions">
        <Button onClick={addBlank}><Plus size={15}/>+ Tạo thời khóa biểu mới</Button>
        <Button variant="outline" onClick={()=>fileInput.current?.click()}><Upload size={15}/>Nhập từ Excel</Button>
        <Button variant="outline" onClick={()=>void handleExportExcel()}><Download size={15}/>Tải mẫu Excel</Button>
       </div>
      </div>
     )}
    </div>
   )}
  </section>
 );
}
