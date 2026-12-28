import{useEffect,useState}from'react';
import{Button}from'../../components/ui/button';
import{examClient}from'../../lib/examClient';
import type{ExamSettings,ExamAction}from'../../../../../packages/shared/src/exam';
import'./exam.css';

interface Props{initial?:ExamSettings;onSaved?:(settings:ExamSettings)=>void;controlsOnly?:boolean}
export default function ExamSettings({initial,onSaved,controlsOnly=false}:Props){
 const[settings,setSettings]=useState<ExamSettings|null>(initial??null),[loading,setLoading]=useState(!initial),[saving,setSaving]=useState(false),[error,setError]=useState(''),[saved,setSaved]=useState(false);
 useEffect(()=>{if(initial)return;let active=true;examClient.getTeacherSettings().then(value=>{if(active)setSettings(value);}).catch(e=>{if(active)setError(e instanceof Error?e.message:'Chưa tải được cấu hình.');}).finally(()=>{if(active)setLoading(false);});return()=>{active=false};},[initial]);
 async function save(){
  if(!settings||saving)return;setSaving(true);setError('');setSaved(false);
  try{const value=await examClient.saveTeacherSettings({...(controlsOnly?{}:{on:settings.on}),maxViolations:Math.max(1,Math.min(20,Math.trunc(settings.maxViolations)||1)),lockMinutes:Math.max(1,Math.min(120,Math.trunc(settings.lockMinutes)||1)),action:settings.action,fullscreen:settings.fullscreen});setSettings(value);setSaved(true);onSaved?.(value);}catch(e){setError(e instanceof Error?e.message:'Chưa lưu được cấu hình.');}finally{setSaving(false);}
 }
 if(loading&&!settings)return<p role="status">Đang tải cấu hình…</p>;
 if(!settings)return<p role="alert" className="exam-error">{error||'Chưa tải được cấu hình.'}</p>;
 return<section className="exam-settings">
  <header><p>CHẾ ĐỘ THI</p><h2>Cấu hình theo trường</h2></header>
  {error&&<p role="alert" className="exam-error">{error}</p>}
  {!controlsOnly&&<label className="exam-switch"><input role="switch"type="checkbox"checked={settings.on}disabled={saving}onChange={event=>setSettings({...settings,on:event.target.checked})}/>Bật chế độ thi</label>}
  <div className="exam-fields">
   <label>Số vi phạm tối đa<input type="number"min="1"max="20"value={settings.maxViolations}disabled={saving}onChange={event=>setSettings({...settings,maxViolations:Number(event.target.value)})}/></label>
   <label>Khi đạt giới hạn<select value={settings.action}disabled={saving}onChange={event=>setSettings({...settings,action:event.target.value as ExamAction})}><option value="redo">Làm lại ngay</option><option value="lock">Khóa rồi làm lại</option><option value="close">Không cho làm lại</option></select></label>
   {settings.action==='lock'&&<label>Khóa (phút)<input type="number"min="1"max="120"value={settings.lockMinutes}disabled={saving}onChange={event=>setSettings({...settings,lockMinutes:Number(event.target.value)})}/></label>}
   <label className="exam-check"><input type="checkbox"checked={settings.fullscreen}disabled={saving}onChange={event=>setSettings({...settings,fullscreen:event.target.checked})}/>Bắt buộc toàn màn hình</label>
  </div>
  {settings.on&&<p className="exam-ai-note">AI tự tắt trong chế độ thi. Trạng thái trước thi sẽ được khôi phục khi tắt thi.</p>}
  <footer><Button disabled={saving||loading}onClick={()=>void save()}>{saving?'Đang lưu…':'Lưu cấu hình'}</Button>{saved&&<span role="status" className="exam-saved">Đã lưu</span>}</footer>
  <small className="exam-hint">Có hiệu lực với học sinh trong khoảng 1 phút.</small>
 </section>;
}
