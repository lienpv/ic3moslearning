import {useEffect,useMemo,useState,useRef} from 'react';
import {RefreshCw,Search,Trash2} from 'lucide-react';
import {Button} from '../../components/ui/button';
import {apiFetch} from '../../lib/api';
import {useTeacherCache} from '../../lib/teacherCache';
import {readTeacherPref,resolveSavedClassId,writeTeacherPref} from '../../lib/teacherPrefs';
import {deriveSchoolFilterOptions,useAutoSuggestion} from '../../lib/useAutoClass';
import {compareClassNames,compareStudentNames,sortClasses} from '../../../../../packages/shared/src/students';
import {formatClassOptionLabel,type SchoolRecord,type TeacherCatalog} from '../../../../../packages/shared/src/teacherCatalog';
import './results.css';
import ExamViolations from './ExamViolations';

interface Attempt{id:string;status?:'done'|'cancelled';score:number|null;passed:boolean|null;at:string;taskNo:number}
interface ResultRow{studentId:string;fullName:string;className:string;machine:string;topic:{id:string;chude:string;test:string};attempts:Attempt[]}
interface ReportRow{studentId?:string;fullName:string;machine:string;tasks:number[];at:string}
interface ReportClass{className:string;students:ReportRow[]}
function todayVN(){return new Date(Date.now()+7*60*60*1000).toISOString().slice(0,10);}
function validTaskPref(value:string|null):string{if(value==='all'||value==='none')return value;const n=Number(value);return Number.isInteger(n)&&n>=1&&n<=20?String(n):'all';}
function reportTimestamp(at:string):number{const ms=Date.parse(at||'');return Number.isFinite(ms)?ms:0;}
function formatReportTimeVN(at:string):string{
 if(!at||!/[T:]/.test(at))return '';
 const ms=Date.parse(at);
 if(!Number.isFinite(ms))return '';
 return new Date(ms+7*60*60*1000).toISOString().slice(11,19);
}
function reportKey(className:string,student:ReportRow):string{return `${className}/${student.studentId||student.fullName}`;}
function reportSignature(student:ReportRow):string{return `${student.at||''}|${[...student.tasks].sort((a,b)=>a-b).join(',')}`;}

export default function ResultsPage({catalog,schools,storageKey}:{catalog:TeacherCatalog;schools?:SchoolRecord[];storageKey?:string}){
 const cache=useTeacherCache();
 const schoolOptions=useMemo(()=>deriveSchoolFilterOptions(schools,catalog.classes),[schools,catalog.classes]);
 const showSchoolFilter=schoolOptions.length>1;
 const [schoolFilter,setSchoolFilter]=useState(()=>{const saved=readTeacherPref(storageKey,'results.schoolId');return saved&&schoolOptions.some(s=>s.id===saved)?saved:'';});
 const effectiveSchoolFilter=showSchoolFilter&&schoolFilter&&schoolOptions.some(s=>s.id===schoolFilter)?schoolFilter:'';
 const orderedClasses=useMemo(()=>{
  const filtered=!effectiveSchoolFilter?catalog.classes:catalog.classes.filter(c=>c.schoolId===effectiveSchoolFilter||c.parentSchoolId===effectiveSchoolFilter);
  return sortClasses(filtered);
 },[catalog.classes,effectiveSchoolFilter]);
 const [day,setDay]=useState(todayVN()),[classId,setClassId]=useState(()=>resolveSavedClassId(readTeacherPref(storageKey,'results.classId'),orderedClasses,orderedClasses[0]?.id||'')),[task,setTask]=useState(()=>validTaskPref(readTeacherPref(storageKey,'results.task'))),[query,setQuery]=useState('');
 const [rows,setRows]=useState<ResultRow[]>(()=>cache?.get<ResultRow[]>(`results:rows:${todayVN()}:${resolveSavedClassId(readTeacherPref(storageKey,'results.classId'),orderedClasses,orderedClasses[0]?.id||'')}:${validTaskPref(readTeacherPref(storageKey,'results.task'))}`)?.data??[]),[reports,setReports]=useState<ReportClass[]>(()=>cache?.get<ReportClass[]>(`results:reports:${todayVN()}:${resolveSavedClassId(readTeacherPref(storageKey,'results.classId'),orderedClasses,orderedClasses[0]?.id||'')}`)?.data??[]);
 const [loadingRows,setLoadingRows]=useState(false),[loadingReports,setLoadingReports]=useState(false),[error,setError]=useState('');
 const [count,setCount]=useState<number|null>(()=>cache?.get<number>(`results:count:${todayVN()}:${resolveSavedClassId(readTeacherPref(storageKey,'results.classId'),orderedClasses,orderedClasses[0]?.id||'')}`)?.data??null),[confirmDelete,setConfirmDelete]=useState<{day:string;classId:string;count:number}|null>(null),[deleting,setDeleting]=useState(false);
 const [sort,setSort]=useState<{key:'fullName'|'className'|'machine';asc:boolean}>({key:'fullName',asc:true});
 const [reportSort,setReportSort]=useState<'latest'|'name'|'machine'>('latest');
 const [freshReportKeys,setFreshReportKeys]=useState<string[]>([]);
 const mounted=useRef(true),rowsVersion=useRef(0),reportsVersion=useRef(0),countVersion=useRef(0),manualClass=useRef(false),prevReportSignatures=useRef<Map<string,string>|null>(null);
 const suggestion=useAutoSuggestion(catalog.classes,undefined,{enabled:catalog.classes.length>0});
 useEffect(()=>{
  if(!manualClass.current&&!deleting&&!confirmDelete&&suggestion){
   if(showSchoolFilter&&suggestion.schoolId&&schoolOptions.some(s=>s.id===suggestion.schoolId))setSchoolFilter(suggestion.schoolId);
   setClassId(suggestion.classId);
  }
 },[suggestion,deleting,confirmDelete,showSchoolFilter,schoolOptions]);
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;rowsVersion.current++;reportsVersion.current++;countVersion.current++;};},[]);
 async function loadRows(){if(!mounted.current)return;const version=++rowsVersion.current,key=`results:rows:${day}:${classId}:${task}`;setLoadingRows(true);setError('');try{const result=await apiFetch<{rows:ResultRow[]}>(`/api/teacher/results?day=${day}&classId=${classId}&task=${encodeURIComponent(task)}`);cache?.set(key,result.rows);if(mounted.current&&version===rowsVersion.current)setRows(result.rows);}catch(e){if(mounted.current&&version===rowsVersion.current)setError(e instanceof Error?e.message:'Chưa tải được kết quả.');}finally{if(mounted.current&&version===rowsVersion.current)setLoadingRows(false);}}
 async function loadReports(trackNew=false){if(!mounted.current)return;const version=++reportsVersion.current,key=`results:reports:${day}:${classId}`;setLoadingReports(true);try{const result=await apiFetch<{classes:ReportClass[]}>(`/api/teacher/reports?day=${day}&classId=${classId}`);cache?.set(key,result.classes);if(mounted.current&&version===reportsVersion.current){const nextMap=new Map<string,string>();for(const cls of result.classes){for(const student of cls.students){nextMap.set(reportKey(cls.className,student),reportSignature(student));}}if(trackNew&&prevReportSignatures.current!==null){const added:string[]=[];for(const [k,sig] of nextMap.entries()){if(!prevReportSignatures.current.has(k)||prevReportSignatures.current.get(k)!==sig)added.push(k);}setFreshReportKeys(added);}prevReportSignatures.current=nextMap;setReports(result.classes);}}catch(e){if(mounted.current&&version===reportsVersion.current)setError(e instanceof Error?e.message:'Chưa tải được bài hoàn thành.');}finally{if(mounted.current&&version===reportsVersion.current)setLoadingReports(false);}}
 async function loadCount(){if(!mounted.current)return;const version=++countVersion.current,key=`results:count:${day}:${classId}`;if(!classId){setCount(0);return;}try{const result=await apiFetch<{count:number}>(`/api/teacher/results/count?day=${day}&classId=${classId}`);cache?.set(key,result.count);if(mounted.current&&version===countVersion.current)setCount(result.count);}catch(e){if(mounted.current&&version===countVersion.current)setError(e instanceof Error?e.message:'Chưa đếm được bài nộp.');}}
 useEffect(()=>{const cached=cache?.get<ResultRow[]>(`results:rows:${day}:${classId}:${task}`);setRows(cached?cached.data:[]);void loadRows();return()=>{rowsVersion.current++;};},[day,classId,task]);
 useEffect(()=>{const cachedReports=cache?.get<ReportClass[]>(`results:reports:${day}:${classId}`);const cachedCount=cache?.get<number>(`results:count:${day}:${classId}`);prevReportSignatures.current=null;setFreshReportKeys([]);setReports(cachedReports?cachedReports.data:[]);setCount(cachedCount?cachedCount.data:null);setConfirmDelete(null);void loadReports(false);void loadCount();return()=>{reportsVersion.current++;countVersion.current++;};},[day,classId]);
 const fold=(text:string)=>text.normalize('NFD').replace(/\p{M}/gu,'').replace(/[đĐ]/g,'d').toLocaleLowerCase('vi');
 const filtered=useMemo(()=>{
  const found=rows.filter(row=>fold(row.fullName).includes(fold(query)));
  return [...found].sort((a,b)=>{
   let compare=0;
   if(sort.key==='fullName')compare=compareStudentNames(a.fullName||'',b.fullName||'');
   else if(sort.key==='className')compare=compareClassNames(a.className||'',b.className||'');
   else compare=(a.machine||'').localeCompare(b.machine||'','vi',{numeric:true,sensitivity:'base'});
   return sort.asc?compare:-compare;
  });
 },[rows,query,sort]);
 const filteredReports=useMemo(()=>{
  const sortStudents=(list:ReportRow[])=>[...list].sort((a,b)=>{
   if(reportSort==='latest'){
    const diff=reportTimestamp(b.at)-reportTimestamp(a.at);
    return diff!==0?diff:compareStudentNames(a.fullName||'',b.fullName||'');
   }
   if(reportSort==='machine'){
    const diff=(a.machine||'').localeCompare(b.machine||'','vi',{numeric:true,sensitivity:'base'});
    return diff!==0?diff:compareStudentNames(a.fullName||'',b.fullName||'');
   }
   return compareStudentNames(a.fullName||'',b.fullName||'');
  });
  return reports
   .map(report=>({...report,students:sortStudents(report.students.filter(student=>fold(student.fullName).includes(fold(query))))}))
   .filter(report=>report.students.length)
   .sort((a,b)=>{
    if(reportSort==='latest'&&!classId){
     const maxA=Math.max(0,...a.students.map(s=>reportTimestamp(s.at)));
     const maxB=Math.max(0,...b.students.map(s=>reportTimestamp(s.at)));
     if(maxB!==maxA)return maxB-maxA;
    }
    return compareClassNames(a.className,b.className);
   });
 },[reports,query,reportSort,classId]);
 const freshSet=useMemo(()=>new Set(freshReportKeys),[freshReportKeys]);
 async function removeResults(){const target=confirmDelete;if(!target||deleting)return;setConfirmDelete(null);setDeleting(true);try{await apiFetch<{deleted:number}>('/api/teacher/results',{method:'DELETE',body:JSON.stringify({day:target.day,classId:target.classId,expectedCount:target.count})});cache?.invalidate('results:');cache?.invalidate('dashboard:');cache?.invalidate('stats:');await Promise.all([loadRows(),loadCount(),loadReports(false)]);}catch(e){if(mounted.current){setError(e instanceof Error?e.message:'Chưa xóa được bài nộp.');await loadCount();}}finally{if(mounted.current)setDeleting(false);}}
 const studentCount=new Set(filtered.map(row=>row.studentId)).size;
 const attemptCount=filtered.reduce((sum,row)=>sum+row.attempts.length,0);
 const passedCount=filtered.reduce((sum,row)=>sum+row.attempts.filter(attempt=>attempt.passed===true).length,0);
 const reportCount=filteredReports.reduce((sum,item)=>sum+item.students.length,0);
 const freshCount=filteredReports.reduce((sum,item)=>sum+item.students.filter(s=>freshSet.has(reportKey(item.className,s))).length,0);
 return <div className="results-page">
  <div className="results-filters">
   <label className="results-field"><span>Ngày</span><input disabled={deleting} aria-label="Ngày kết quả" type="date" value={day} onChange={e=>setDay(e.target.value)}/></label>
   {showSchoolFilter&&<label className="results-field"><span>Trường / Cơ sở</span><select disabled={deleting} aria-label="Trường kết quả" value={effectiveSchoolFilter} onChange={e=>{const next=e.target.value;manualClass.current=true;setSchoolFilter(next);writeTeacherPref(storageKey,'results.schoolId',next);const nextClasses=!next?sortClasses(catalog.classes):sortClasses(catalog.classes.filter(c=>c.schoolId===next||c.parentSchoolId===next));const nextClassId=nextClasses.some(c=>c.id===classId)?classId:(nextClasses[0]?.id||'');setClassId(nextClassId);writeTeacherPref(storageKey,'results.classId',nextClassId);}}><option value="">Tất cả</option>{schoolOptions.map(s=><option key={s.id} value={s.id}>{s.isBranch?`└ ${s.name}`:s.name}</option>)}</select></label>}
   <label className="results-field"><span>Lớp</span><select disabled={deleting} aria-label="Lớp kết quả" value={classId} onChange={e=>{const next=e.target.value;manualClass.current=true;setClassId(next);writeTeacherPref(storageKey,'results.classId',next);}}><option value="">Tất cả</option>{orderedClasses.map(c=><option key={c.id} value={c.id}>{formatClassOptionLabel(c,orderedClasses)}</option>)}</select></label>
   <label className="results-field"><span>Nhiệm vụ</span><select aria-label="Nhiệm vụ" value={task} onChange={e=>{const next=e.target.value;setTask(next);writeTeacherPref(storageKey,'results.task',next);}}><option value="all">Tất cả</option><option value="none">Không thuộc nhiệm vụ</option>{Array.from({length:20},(_,i)=>i+1).map(no=><option key={no} value={String(no)}>Nhiệm vụ {no}</option>)}</select></label>
   <label className="results-field results-search-field"><span>Tìm học sinh</span><span className="results-search"><Search size={15}/><input aria-label="Tìm học sinh" placeholder="Nhập tên học sinh…" value={query} onChange={e=>setQuery(e.target.value)}/></span></label>
  </div>
  <ExamViolations day={day} classId={classId||undefined}/>
  {error&&<p role="alert" className="form-error">{error}</p>}
  <div className="results-summary">
   <div className="results-stat is-accent"><span>Học sinh làm bài</span><b>{studentCount}</b></div>
   <div className="results-stat"><span>Tổng lượt nộp</span><b>{attemptCount}</b></div>
   <div className="results-stat is-pass"><span>Lượt đạt</span><b>{passedCount}</b></div>
   <div className="results-stat"><span>Báo hoàn thành</span><b>{reportCount}</b></div>
  </div>
  <div className="results-grid">
   <section className="results-panel results-panel-main">
    <div className="results-panel-head"><div><p>KẾT QUẢ LÀM BÀI</p><h2>{studentCount} học sinh</h2></div><Button size="sm" variant="outline" disabled={loadingRows} onClick={()=>void loadRows()}><RefreshCw size={14} className={loadingRows?'spinning':''}/>Tải lại</Button></div>
    <div className="results-table-wrap"><table className="teacher-table results-table"><thead><tr>{([['fullName','Học sinh'],['className','Lớp'],['machine','Máy']] as const).map(([key,label])=><th key={key}><button className="sort-button" onClick={()=>setSort(current=>({key,asc:current.key===key?!current.asc:true}))}>{label}{sort.key===key?(sort.asc?' ↑':' ↓'):''}</button></th>)}<th>Bộ đề</th><th>Các lần nộp</th></tr></thead><tbody>{filtered.map(row=><tr key={row.studentId+'/'+row.topic.id}><td><b>{row.fullName}</b></td><td>{row.className}</td><td>{row.machine||'—'}</td><td><small>{row.topic.chude}</small><b>{row.topic.test}</b></td><td><div className="score-chips">{row.attempts.map(attempt=><span key={attempt.id} data-status={attempt.passed===true?'pass':attempt.passed===false?'fail':'none'} title={attempt.at}><b>{attempt.status==='cancelled'?'Bị hủy':attempt.score===null?'—':attempt.score}</b><small>{attempt.taskNo?`NV${attempt.taskNo}`:''}</small></span>)}</div></td></tr>)}{!loadingRows&&!filtered.length&&<tr><td colSpan={5} className="results-table-empty">Chưa có lượt nộp bài nào phù hợp.</td></tr>}</tbody></table></div>
    <div className="delete-results"><span>{count===null?'Đang đếm bài nộp…':`Sẽ xóa ${count} bài đã nộp`}</span>{confirmDelete?<div><Button size="sm" variant="default" disabled={deleting||!count} onClick={()=>void removeResults()}>Xác nhận xóa</Button><Button size="sm" variant="outline" onClick={()=>setConfirmDelete(null)}>Hủy</Button></div>:<Button size="sm" variant="outline" disabled={!classId||count===null||count===0||deleting} onClick={()=>setConfirmDelete(count===null?null:{day,classId,count})}><Trash2 size={14}/>Xóa bài đã nộp</Button>}</div>
   </section>
   <section className="results-panel results-panel-reports">
    <div className="results-panel-head"><div><p>BÀI HOÀN THÀNH</p><h2>{reportCount} báo cáo{freshCount>0&&<span className="report-new-summary">+{freshCount} mới</span>}</h2></div><Button size="sm" variant="outline" disabled={loadingReports} onClick={()=>void loadReports(true)}><RefreshCw size={14} className={loadingReports?'spinning':''}/>Tải lại</Button></div>
    {filteredReports.length?<><div className="report-sort-bar" role="group" aria-label="Sắp xếp bài hoàn thành">{([['latest','Mới nhất'],['name','Tên A–Z'],['machine','Số máy']] as const).map(([key,label])=><button key={key} type="button" className={reportSort===key?'is-active':undefined} aria-pressed={reportSort===key} onClick={()=>setReportSort(key)}>{label}</button>)}</div><div className="report-columns" aria-hidden="true"><span>HỌC SINH</span><span>MÁY</span></div><div className="report-list">{filteredReports.map(report=><div key={report.className}><div className="report-class-head"><h3>Lớp {report.className}</h3><span className="report-class-count">{report.students.length} HS</span></div>{report.students.map(student=>{const rKey=reportKey(report.className,student);const isFresh=freshSet.has(rKey);const time=formatReportTimeVN(student.at);return <article className={'report-row'+(isFresh?' is-fresh':'')} key={rKey} title={isFresh?'Vừa mới báo hoàn thành — bấm để bỏ đánh dấu':undefined} onClick={isFresh?()=>setFreshReportKeys(keys=>keys.filter(k=>k!==rKey)):undefined}><div className="report-student"><div className="report-name-line"><b>{student.fullName}</b>{isFresh&&<span className="report-new-badge">Mới</span>}</div><div className="report-tasks">{student.tasks.map(no=><span key={no} className="report-task-chip">{`NV${no}`}</span>)}{time&&<time className="report-time" dateTime={student.at}>{time}</time>}</div></div><strong className="report-machine" title={student.machine?`Máy ${student.machine}`:'Chưa ghi nhận số máy'}>{student.machine||'—'}</strong></article>;})}</div>)}</div></>:<p className="results-empty">Chưa có bài hoàn thành trong ngày.</p>}
   </section>
  </div>
 </div>;
}
