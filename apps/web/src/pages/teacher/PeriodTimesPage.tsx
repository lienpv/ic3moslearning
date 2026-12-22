import {useEffect,useState} from 'react';
import {apiFetch} from '../../lib/api';
import {SLOTS} from '../../../../../packages/shared/src/roster';
import {Button} from '../../components/ui/button';
import './regular-attendance.css';

export default function PeriodTimesPage(){
 const [times,setTimes]=useState<string[]>(Array(8).fill('')),[error,setError]=useState(''),[loading,setLoading]=useState(true),[saving,setSaving]=useState(false);
 useEffect(()=>{let active=true;void apiFetch<{times:string[]}>('/api/teacher/period-times').then(result=>{if(active){setTimes(result.times);setError('');}}).catch(e=>{if(active)setError(e instanceof Error?e.message:'Chưa tải được giờ vào–ra.');}).finally(()=>{if(active)setLoading(false);});return()=>{active=false;};},[]);
 async function save(){setSaving(true);setError('');try{await apiFetch('/api/teacher/period-times',{method:'PUT',body:JSON.stringify({times})});}catch(e){setError(e instanceof Error?e.message:'Chưa lưu được giờ vào–ra.');}finally{setSaving(false);}}
 return <section className="regular-page regular-period-times">
  <h2>Thời gian ra vào lớp</h2><p>Nhập giờ bắt đầu–kết thúc cho từng tiết. Để trống nếu chưa cấu hình.</p>
  {error&&<p role="alert" className="form-error">{error}</p>}
  {loading?<p role="status">Đang tải khung giờ…</p>:<div className="period-times-grid">{SLOTS.map((slot,index)=><label key={slot}><span>{slot}</span><input disabled={saving} aria-label={`Giờ ${slot}`} placeholder="07h30-08h05" value={times[index]||''} onChange={event=>setTimes(values=>values.map((value,i)=>i===index?event.target.value:value))}/></label>)}</div>}
  <Button disabled={saving||loading} onClick={()=>void save()}>{saving?'Đang lưu…':'Lưu giờ vào–ra'}</Button>
 </section>;
}
