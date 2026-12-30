import {useEffect,useMemo,useRef,useState} from 'react';
import {apiFetch} from '../../lib/api';
import {useTeacherCache} from '../../lib/teacherCache';
import {formatSuggestionHint,useAutoSuggestion} from '../../lib/useAutoClass';
import {readTeacherPref,writeTeacherPref} from '../../lib/teacherPrefs';
import {SLOTS} from '../../../../../packages/shared/src/roster';
import {buildSchoolTree,type SchoolRecord,type TeacherClass} from '../../../../../packages/shared/src/teacherCatalog';
import {Button} from '../../components/ui/button';
import './regular-attendance.css';

const MORNING_SLOTS=SLOTS.slice(0,5);
const AFTERNOON_SLOTS=SLOTS.slice(5);

export default function PeriodTimesPage({schools=[],classes,storageKey}:{schools?:SchoolRecord[];classes?:TeacherClass[];storageKey?:string}={}){
 const cache=useTeacherCache();
 const assignableSchools=useMemo(()=>schools.filter(s=>s.assigned!==false),[schools]);
 const schoolTree=useMemo(()=>buildSchoolTree(assignableSchools),[assignableSchools]);
 const manualSchool=useRef(false);
 const [schoolId,setSchoolId]=useState(()=>{
  if(assignableSchools.length<=1)return assignableSchools[0]?.id||'';
  const saved=readTeacherPref(storageKey,'periodTimes.schoolId');
  return saved&&assignableSchools.some(s=>s.id===saved)?saved:assignableSchools[0]?.id||'';
 });
 const suggestion=useAutoSuggestion(classes,undefined,{enabled:assignableSchools.length>1&&!!classes?.length});
 useEffect(()=>{
  if(assignableSchools.length<=1||manualSchool.current||!suggestion?.schoolId)return;
  if(assignableSchools.some(s=>s.id===suggestion.schoolId))setSchoolId(suggestion.schoolId);
 },[assignableSchools,suggestion]);
 const effectiveSchoolId=assignableSchools.length<=1?(assignableSchools[0]?.id||''):(schoolId&&assignableSchools.some(s=>s.id===schoolId)?schoolId:assignableSchools[0]?.id||'');
 const isAutoSchool=assignableSchools.length>1&&!manualSchool.current&&!!suggestion?.schoolId&&suggestion.schoolId===effectiveSchoolId;
 const [times,setTimes]=useState<string[]>(Array(8).fill('')),[error,setError]=useState(''),[loading,setLoading]=useState(true),[saving,setSaving]=useState(false);

 useEffect(()=>{
  let active=true;
  setLoading(true);
  const query=effectiveSchoolId?`?schoolId=${encodeURIComponent(effectiveSchoolId)}`:'';
  void apiFetch<{times:string[]}>('/api/teacher/period-times'+query)
   .then(result=>{if(active){setTimes(result.times);setError('');}})
   .catch(e=>{if(active)setError(e instanceof Error?e.message:'Chưa tải được giờ vào–ra.');})
   .finally(()=>{if(active)setLoading(false);});
  return()=>{active=false;};
 },[effectiveSchoolId]);

 async function save(){
  setSaving(true);setError('');
  try{
   await apiFetch('/api/teacher/period-times',{
    method:'PUT',
    body:JSON.stringify({times,...(effectiveSchoolId?{schoolId:effectiveSchoolId}:{})})
   });
   cache?.invalidate('autoClass:');
  }catch(e){
   setError(e instanceof Error?e.message:'Chưa lưu được giờ vào–ra.');
  }finally{
   setSaving(false);
  }
 }
 const renderSlot=(slot:string,index:number)=><label key={slot}><span>{slot}</span><input disabled={saving} aria-label={`Giờ ${slot}`} placeholder="07h30-08h05" value={times[index]||''} onChange={event=>setTimes(values=>values.map((value,i)=>i===index?event.target.value:value))}/></label>;
 return <section className="regular-page regular-period-times">
  {assignableSchools.length>1&&<div className="settings-toolbar">
   <label className="settings-scope-field">
    <span>Trường / Cơ sở{isAutoSchool&&suggestion&&<span className={'auto-class-badge'+(suggestion.status==='upcoming'?' is-upcoming':'')} title={formatSuggestionHint(suggestion)}>Theo TKB</span>}</span>
    <select aria-label="Trường / Cơ sở khung giờ học" value={effectiveSchoolId} disabled={saving||loading} onChange={e=>{const next=e.target.value;manualSchool.current=true;setSchoolId(next);writeTeacherPref(storageKey,'periodTimes.schoolId',next);}}>
     {schoolTree.map(s=><option key={s.id} value={s.id}>{s.isBranch?`└ ${s.name}`:s.name}</option>)}
    </select>
   </label>
  </div>}
  {error&&<p role="alert" className="form-error">{error}</p>}
  {loading?<p role="status">Đang tải khung giờ…</p>:<>
   <div className="period-session-group">
    <h3 className="period-session-title">Buổi sáng (5 tiết)</h3>
    <div className="period-times-grid period-times-morning">{MORNING_SLOTS.map((slot,i)=>renderSlot(slot,i))}</div>
   </div>
   <div className="period-session-group">
    <h3 className="period-session-title">Buổi chiều (3 tiết)</h3>
    <div className="period-times-grid period-times-afternoon">{AFTERNOON_SLOTS.map((slot,i)=>renderSlot(slot,i+5))}</div>
   </div>
  </>}
  <div className="period-times-actions"><Button disabled={saving||loading} onClick={()=>void save()}>{saving?'Đang lưu…':'Lưu giờ vào–ra'}</Button></div>
 </section>;
}
