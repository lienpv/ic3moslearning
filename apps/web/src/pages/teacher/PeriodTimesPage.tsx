import {useEffect,useState} from 'react';
import {apiFetch} from '../../lib/api';
import {SLOTS} from '../../../../../packages/shared/src/roster';
import {Button} from '../../components/ui/button';
import './regular-attendance.css';

const MORNING_SLOTS=SLOTS.slice(0,5);
const AFTERNOON_SLOTS=SLOTS.slice(5);

export default function PeriodTimesPage(){
 const [times,setTimes]=useState<string[]>(Array(8).fill('')),[error,setError]=useState(''),[loading,setLoading]=useState(true),[saving,setSaving]=useState(false);
 useEffect(()=>{let active=true;void apiFetch<{times:string[]}>('/api/teacher/period-times').then(result=>{if(active){setTimes(result.times);setError('');}}).catch(e=>{if(active)setError(e instanceof Error?e.message:'Chưa tải được giờ vào–ra.');}).finally(()=>{if(active)setLoading(false);});return()=>{active=false;};},[]);
 async function save(){setSaving(true);setError('');try{await apiFetch('/api/teacher/period-times',{method:'PUT',body:JSON.stringify({times})});}catch(e){setError(e instanceof Error?e.message:'Chưa lưu được giờ vào–ra.');}finally{setSaving(false);}}
 const renderSlot=(slot:string,index:number)=><label key={slot}><span>{slot}</span><input disabled={saving} aria-label={`Giờ ${slot}`} placeholder="07h30-08h05" value={times[index]||''} onChange={event=>setTimes(values=>values.map((value,i)=>i===index?event.target.value:value))}/></label>;
 return <section className="regular-page regular-period-times">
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
