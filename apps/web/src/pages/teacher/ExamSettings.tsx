import{useEffect,useState}from'react';
import{AlertTriangle,CheckCircle2,Maximize2,ShieldCheck}from'lucide-react';
import{Button}from'../../components/ui/button';
import{examClient}from'../../lib/examClient';
import type{ExamSettings,ExamAction}from'../../../../../packages/shared/src/exam';
import'./settings-ai.css';
import'./exam.css';

interface Props{initial?:ExamSettings;onSaved?:(settings:ExamSettings)=>void;controlsOnly?:boolean}

function actionSummary(action:ExamAction,lockMinutes:number):string{
 if(action==='lock')return `Khóa ${Math.max(1,Math.min(120,Math.trunc(lockMinutes)||1))} phút`;
 if(action==='close')return 'Đóng bài';
 return 'Làm lại ngay';
}

function actionHelp(action:ExamAction):string{
 if(action==='lock')return 'Tạm khóa học sinh trong số phút bên cạnh rồi mới cho phép làm lại.';
 if(action==='close')return 'Hủy bài và không cho học sinh tự làm lại cho tới khi giáo viên mở khóa.';
 return 'Hủy lượt hiện tại và cho học sinh bắt đầu lại từ đầu ngay.';
}

export default function ExamSettings({initial,onSaved,controlsOnly=false}:Props){
 const[settings,setSettings]=useState<ExamSettings|null>(initial??null),[loading,setLoading]=useState(!initial),[saving,setSaving]=useState(false),[error,setError]=useState(''),[saved,setSaved]=useState(false);
 useEffect(()=>{if(initial)return;let active=true;examClient.getTeacherSettings().then(value=>{if(active)setSettings(value);}).catch(e=>{if(active)setError(e instanceof Error?e.message:'Chưa tải được cấu hình.');}).finally(()=>{if(active)setLoading(false);});return()=>{active=false};},[initial]);
 async function save(){
  if(!settings||saving)return;setSaving(true);setError('');setSaved(false);
  try{const value=await examClient.saveTeacherSettings({...(controlsOnly?{}:{on:settings.on}),maxViolations:Math.max(1,Math.min(20,Math.trunc(settings.maxViolations)||1)),lockMinutes:Math.max(1,Math.min(120,Math.trunc(settings.lockMinutes)||1)),action:settings.action,fullscreen:settings.fullscreen});setSettings(value);setSaved(true);onSaved?.(value);}catch(e){setError(e instanceof Error?e.message:'Chưa lưu được cấu hình.');}finally{setSaving(false);}
 }
 if(loading&&!settings)return<p role="status">Đang tải cấu hình…</p>;
 if(!settings)return<p role="alert" className="exam-error">{error||'Chưa tải được cấu hình.'}</p>;
 const summary=`Tối đa ${Math.max(1,Math.min(20,Math.trunc(settings.maxViolations)||1))} lần · ${actionSummary(settings.action,settings.lockMinutes)}${settings.fullscreen?' · Toàn màn hình':''}`;
 return<section className="exam-settings">
  <header className="exam-settings-head">
   <div>
    <p>QUY CHẾ GIÁM SÁT THI</p>
    <h2><ShieldCheck size={19}/>Cấu hình theo trường</h2>
   </div>
   <span className="exam-summary-pill">{summary}</span>
  </header>
  {error&&<p role="alert" className="exam-error">{error}</p>}
  {!controlsOnly&&<label className="exam-switch"><span>Bật chế độ thi</span><input role="switch"type="checkbox"className="ui-switch is-exam"checked={settings.on}disabled={saving}onChange={event=>{setSaved(false);setSettings({...settings,on:event.target.checked});}}/></label>}
  <div className="exam-fields">
   <label className="exam-field">
    <span>Số vi phạm tối đa</span>
    <span className="exam-input-unit">
     <input type="number"min="1"max="20"value={settings.maxViolations}disabled={saving}onChange={event=>{setSaved(false);setSettings({...settings,maxViolations:Number(event.target.value)});}}/>
     <span>lần</span>
    </span>
    <small>Số lần rời tab / thoát toàn màn hình trước khi áp dụng xử lý (1–20).</small>
   </label>
   <label className="exam-field">
    <span>Khi đạt giới hạn</span>
    <select value={settings.action}disabled={saving}onChange={event=>{setSaved(false);setSettings({...settings,action:event.target.value as ExamAction});}}>
     <option value="redo">Làm lại ngay</option>
     <option value="lock">Khóa rồi làm lại</option>
     <option value="close">Không cho làm lại</option>
    </select>
    <small>{actionHelp(settings.action)}</small>
   </label>
   {settings.action==='lock'&&<label className="exam-field">
    <span>Khóa (phút)</span>
    <span className="exam-input-unit">
     <input type="number"min="1"max="120"value={settings.lockMinutes}disabled={saving}onChange={event=>{setSaved(false);setSettings({...settings,lockMinutes:Number(event.target.value)});}}/>
     <span>phút</span>
    </span>
    <small>Thời gian chờ trước khi học sinh được làm lại (1–120 phút).</small>
   </label>}
   <label className="exam-toggle-row">
    <span>
     <Maximize2 size={18}/>
     <span className="exam-toggle-copy">
      <b>Bắt buộc toàn màn hình</b>
      <small>Yêu cầu học sinh bật chế độ toàn màn hình trong suốt quá trình làm bài thi.</small>
     </span>
    </span>
    <input type="checkbox"className="ui-switch"checked={settings.fullscreen}disabled={saving}onChange={event=>{setSaved(false);setSettings({...settings,fullscreen:event.target.checked});}}/>
   </label>
  </div>
  {settings.on&&<p className="exam-ai-note"><AlertTriangle size={16}/><span>AI tự tắt trong chế độ thi. Trạng thái trước thi sẽ được khôi phục khi tắt thi.</span></p>}
  <footer>
   <div className="exam-footer-actions">
    <Button disabled={saving||loading}onClick={()=>void save()}>{saving?'Đang lưu…':'Lưu cấu hình'}</Button>
    {saved&&<span role="status" className="exam-saved"><CheckCircle2 size={15}/>Đã lưu</span>}
   </div>
   <small className="exam-hint">Có hiệu lực với học sinh trong khoảng 1 phút.</small>
  </footer>
 </section>;
}
