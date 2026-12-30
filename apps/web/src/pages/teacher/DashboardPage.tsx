import {useEffect,useMemo,useState} from 'react';
import {BarChart3,CheckCircle2,ListChecks,XCircle} from 'lucide-react';
import {apiFetch} from '../../lib/api';
import {useTeacherCache} from '../../lib/teacherCache';
import {readTeacherPref,resolveSavedClassId,writeTeacherPref} from '../../lib/teacherPrefs';
import {sortClasses} from '../../../../../packages/shared/src/students';
import type {TeacherCatalog} from '../../../../../packages/shared/src/teacherCatalog';
import {buildDashboard,type DashboardSource} from '../../../../../packages/shared/src/dashboard';
import {BarChart} from './components/BarChart';
import TeacherHealthBanner from '../../components/TeacherHealthBanner';
import './results.css';
function todayVN(){return new Date(Date.now()+7*60*60*1000).toISOString().slice(0,10);}

export default function DashboardPage({catalog,storageKey}:{catalog:TeacherCatalog;storageKey?:string}){
 const cache=useTeacherCache();
 const orderedClasses=useMemo(()=>sortClasses(catalog.classes),[catalog.classes]);
 const [day,setDay]=useState(todayVN()),[classId,setClassId]=useState(()=>resolveSavedClassId(readTeacherPref(storageKey,'dashboard.classId'),orderedClasses,orderedClasses[0]?.id||'')),[days,setDays]=useState<7|14>(()=>readTeacherPref(storageKey,'dashboard.days')==='14'?14:7);
 const key=JSON.stringify([day,classId,days]),cacheKey=`dashboard:${day}:${classId}:${days}`,validDay=/^\d{4}-\d{2}-\d{2}$/.test(day)&&Number.isFinite(Date.parse(day+'T00:00:00Z'));
 const [source,setSource]=useState<{key:string;value:DashboardSource}|null>(()=>{const cached=cache?.get<DashboardSource>(cacheKey);return cached?{key,value:cached.data}:null;}),[error,setError]=useState('');
 useEffect(()=>{
  let active=true;const cached=cache?.get<DashboardSource>(cacheKey);setSource(cached?{key,value:cached.data}:null);setError('');if(!validDay)return;
  void apiFetch<DashboardSource>(`/api/teacher/dashboard/source?day=${day}&classId=${classId}&days=${days}`).then(value=>{cache?.set(cacheKey,value);if(active){setSource({key,value});setError('');}}).catch(e=>{if(active)setError(e instanceof Error?e.message:'Chưa tải được dashboard.');});
  return()=>{active=false;};
 },[day,classId,days,cache,cacheKey,key,validDay]);
 const data=validDay&&source?.key===key?buildDashboard(source.value,day,days):null;
 return <div className="dashboard-page">
  <TeacherHealthBanner/>
  <div className="results-filters dashboard-filters">
   <label className="results-field"><span>Ngày</span><input aria-label="Ngày dashboard" type="date" value={day} onChange={e=>setDay(e.target.value)}/></label>
   <label className="results-field"><span>Lớp</span><select aria-label="Lớp dashboard" value={classId} onChange={e=>{const next=e.target.value;setClassId(next);writeTeacherPref(storageKey,'dashboard.classId',next);}}><option value="">Tất cả</option>{orderedClasses.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
   <label className="results-field"><span>Khoảng thời gian</span><select aria-label="Khoảng ngày" value={days} onChange={e=>{const next=Number(e.target.value) as 7|14;setDays(next);writeTeacherPref(storageKey,'dashboard.days',String(next));}}><option value={7}>7 ngày</option><option value={14}>14 ngày</option></select></label>
  </div>
  {error&&<p role="alert" className="form-error">{error}</p>}
  {!data?<p role="status">Đang tải dashboard…</p>:<>
   <div className="dashboard-cards">
    <article><BarChart3 size={21}/><span>Bài nộp</span><b>{data.cards.submissions}</b></article>
    <article><CheckCircle2 size={21}/><span>Đạt</span><b>{data.cards.passed}</b></article>
    <article><XCircle size={21}/><span>Chưa đạt</span><b>{data.cards.failed}</b></article>
    <article><ListChecks size={21}/><span>Điểm trung bình</span><b>{data.cards.average}</b></article>
   </div>
   <section className="dashboard-panel"><div className="results-panel-head"><div><p>SỐ BÀI NỘP</p><h2>{days} ngày gần nhất</h2></div></div><BarChart data={data.series}/></section>
   <div className="dashboard-table-grid">
    <section className="dashboard-panel"><h2>Top bộ đề</h2><table className="teacher-table"><thead><tr><th>Bộ đề</th><th>Bài nộp</th><th>Đạt</th></tr></thead><tbody>{data.topTopics.map(topic=><tr key={topic.topicId}><td>{topic.title}</td><td>{topic.count}</td><td>{topic.passed}</td></tr>)}</tbody></table></section>
    <section className="dashboard-panel"><h2>Theo lớp</h2><table className="teacher-table"><thead><tr><th>Lớp</th><th>Bài nộp</th><th>Đạt</th></tr></thead><tbody>{data.byClass.map(row=><tr key={row.classId}><td>{row.name}</td><td>{row.submissions}</td><td>{row.passed}</td></tr>)}</tbody></table></section>
   </div>
  </>}
 </div>;
}
