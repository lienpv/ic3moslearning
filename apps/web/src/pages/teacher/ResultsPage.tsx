import {useEffect,useMemo,useState} from 'react';
import {RefreshCw,Trash2} from 'lucide-react';
import {Button} from '../../components/ui/button';
import {apiFetch} from '../../lib/api';
import type {TeacherCatalog} from '../../../../../packages/shared/src/teacherCatalog';
import './results.css';

interface Attempt{id:string;score:number|null;passed:boolean|null;at:string;taskNo:number}
interface ResultRow{studentId:string;fullName:string;className:string;machine:string;topic:{id:string;chude:string;test:string};attempts:Attempt[]}
interface ReportRow{fullName:string;machine:string;tasks:number[];at:string}
interface ReportClass{className:string;students:ReportRow[]}
function todayVN(){return new Date(Date.now()+7*60*60*1000).toISOString().slice(0,10);}

export default function ResultsPage({catalog}:{catalog:TeacherCatalog}){
 const [day,setDay]=useState(todayVN()),[classId,setClassId]=useState(catalog.classes[0]?.id||''),[task,setTask]=useState('all'),[query,setQuery]=useState('');
 const [rows,setRows]=useState<ResultRow[]>([]),[reports,setReports]=useState<ReportClass[]>([]);
 const [loadingRows,setLoadingRows]=useState(false),[loadingReports,setLoadingReports]=useState(false),[error,setError]=useState('');
 const [count,setCount]=useState<number|null>(null),[confirmDelete,setConfirmDelete]=useState(false);
 const [sort,setSort]=useState<{key:'fullName'|'className'|'machine';asc:boolean}>({key:'fullName',asc:true});
 async function loadRows(){setLoadingRows(true);setError('');try{const result=await apiFetch<{rows:ResultRow[]}>(`/api/teacher/results?day=${day}&classId=${classId}&task=${encodeURIComponent(task)}&q=${encodeURIComponent(query)}`);setRows(result.rows);}catch(e){setError(e instanceof Error?e.message:'Chưa tải được kết quả.');}finally{setLoadingRows(false);}}
 async function loadReports(){setLoadingReports(true);try{const result=await apiFetch<{classes:ReportClass[]}>(`/api/teacher/reports?day=${day}&classId=${classId}`);setReports(result.classes);}catch(e){setError(e instanceof Error?e.message:'Chưa tải được bài hoàn thành.');}finally{setLoadingReports(false);}}
 async function loadCount(){if(!classId){setCount(0);return;}try{const result=await apiFetch<{count:number}>(`/api/teacher/results/count?day=${day}&classId=${classId}`);setCount(result.count);}catch(e){setError(e instanceof Error?e.message:'Chưa đếm được bài nộp.');}}
 useEffect(()=>{void loadRows();void loadReports();void loadCount();},[day,classId,task]);
 const filtered=useMemo(()=>{
  const found=rows.filter(row=>row.fullName.toLocaleLowerCase('vi').includes(query.toLocaleLowerCase('vi')));
  return [...found].sort((a,b)=>{
   const av=a[sort.key]||'',bv=b[sort.key]||'';
   const compare=av.localeCompare(bv,'vi');
   return sort.asc?compare:-compare;
  });
 },[rows,query,sort]);
 const filteredReports=useMemo(()=>reports.map(report=>({...report,students:report.students.filter(student=>student.fullName.toLocaleLowerCase('vi').includes(query.toLocaleLowerCase('vi')))})).filter(report=>report.students.length),[reports,query]);
 async function removeResults(){if(!classId||count===null)return;setConfirmDelete(false);setLoadingRows(true);try{await apiFetch<{deleted:number}>('/api/teacher/results',{method:'DELETE',body:JSON.stringify({day,classId})});await Promise.all([loadRows(),loadCount(),loadReports()]);}catch(e){setError(e instanceof Error?e.message:'Chưa xóa được bài nộp.');}finally{setLoadingRows(false);}}
 return <div className="results-page">
  <div className="teacher-filters results-filters">
   <input aria-label="Ngày kết quả" type="date" value={day} onChange={e=>setDay(e.target.value)}/>
   <select aria-label="Lớp kết quả" value={classId} onChange={e=>setClassId(e.target.value)}><option value="">Tất cả lớp</option>{catalog.classes.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select>
   <select aria-label="Nhiệm vụ" value={task} onChange={e=>setTask(e.target.value)}><option value="all">Tất cả nhiệm vụ</option><option value="none">Không thuộc nhiệm vụ</option>{Array.from({length:20},(_,i)=>i+1).map(no=><option key={no} value={String(no)}>Nhiệm vụ {no}</option>)}</select>
   <input aria-label="Tìm học sinh" placeholder="Tìm học sinh" value={query} onChange={e=>setQuery(e.target.value)}/>
  </div>
  {error&&<p role="alert" className="form-error">{error}</p>}
  <div className="results-grid">
   <section className="results-panel">
    <div className="results-panel-head"><div><p>KẾT QUẢ LÀM BÀI</p><h2>{filtered.length} học sinh</h2></div><Button size="sm" variant="outline" disabled={loadingRows} onClick={()=>void loadRows()}><RefreshCw size={15} className={loadingRows?'spinning':''}/>Tải lại</Button></div>
    <div className="results-table-wrap"><table className="teacher-table results-table"><thead><tr>{([['fullName','Học sinh'],['className','Lớp'],['machine','Máy']] as const).map(([key,label])=><th key={key}><button className="sort-button" onClick={()=>setSort(current=>({key,asc:current.key===key?!current.asc:true}))}>{label}{sort.key===key?(sort.asc?' ↑':' ↓'):''}</button></th>)}<th>Bộ đề</th><th>Các lần nộp</th></tr></thead><tbody>{filtered.map(row=><tr key={row.studentId}><td><b>{row.fullName}</b></td><td>{row.className}</td><td>{row.machine||'—'}</td><td><small>{row.topic.chude}</small><b>{row.topic.test}</b></td><td><div className="score-chips">{row.attempts.map(attempt=><span key={attempt.id} data-status={attempt.passed===true?'pass':attempt.passed===false?'fail':'none'} title={attempt.at}><b>{attempt.score===null?'—':attempt.score}</b><small>{attempt.taskNo?`NV${attempt.taskNo}`:''}</small></span>)}</div></td></tr>)}</tbody></table></div>
    <div className="delete-results"><span>{count===null?'Đang đếm bài nộp…':`Sẽ xóa ${count} bài đã nộp`}</span>{confirmDelete?<div><Button size="sm" variant="default" disabled={!count} onClick={()=>void removeResults()}>Xác nhận xóa</Button><Button size="sm" variant="outline" onClick={()=>setConfirmDelete(false)}>Hủy</Button></div>:<Button size="sm" variant="outline" disabled={!classId||count===0} onClick={()=>setConfirmDelete(true)}><Trash2 size={15}/>Xóa bài đã nộp</Button>}</div>
   </section>
   <section className="results-panel">
    <div className="results-panel-head"><div><p>BÀI HOÀN THÀNH</p><h2>{filteredReports.reduce((sum,item)=>sum+item.students.length,0)} báo cáo</h2></div><Button size="sm" variant="outline" disabled={loadingReports} onClick={()=>void loadReports()}><RefreshCw size={15} className={loadingReports?'spinning':''}/>Tải lại</Button></div>
    {filteredReports.length?<div className="report-list">{filteredReports.map(report=><div key={report.className}><h3>{report.className}</h3>{report.students.map(student=><article key={student.fullName}><div><b>{student.fullName}</b><small>Máy: {student.machine||'—'}</small></div><span>{student.tasks.map(no=>`NV${no}`).join(', ')}</span></article>)}</div>)}</div>:<p className="results-empty">Chưa có bài hoàn thành trong ngày.</p>}
   </section>
  </div>
 </div>;
}
