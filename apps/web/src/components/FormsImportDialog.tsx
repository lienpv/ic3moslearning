import {useEffect,useRef,useState} from 'react';
import {X,Download,RefreshCw} from 'lucide-react';
import type {TeacherTopic} from '../../../../packages/shared/src/teacherCatalog';
import type {QuestionBankCatalog} from '../../../../packages/shared/src/questionBank';
import type {FormQuestion,FormIssue} from '../../../../supabase/functions/api/forms/normalize';
import {apiFetch} from '../lib/api';
import {loadGoogleFormsClient,authorizeForms,parseGoogleFormId} from '../lib/googleForms';
import {Button} from './ui/button';
import './forms-import.css';
interface Preview{preview:string|null;sourceTitle:string;copied:boolean;questions:FormQuestion[];issues:FormIssue[];rawTotal:number;skippedIdentity:number;media:number}
export default function FormsImportDialog({topic,onClose,onSaved,onOpenTopic}:{topic:TeacherTopic;onClose:()=>void;onSaved:()=>void;onOpenTopic?:(id:string)=>void}){
 const canEditLink=topic.canEdit!==false&&(topic.canEdit===true||topic.kind==='teacher');
 const dialog=useRef<HTMLDialogElement>(null),savedFormId=useRef<string|null>(topic.formId),versionRef=useRef<number|undefined>(topic.version),linkedChanged=useRef(false);
 const [formInput,setFormInput]=useState(topic.formId?'https://docs.google.com/forms/d/'+topic.formId+'/edit':'');
 const [clientId,setClientId]=useState<string|null|undefined>(),[error,setError]=useState(''),[busy,setBusy]=useState(false),[preview,setPreview]=useState<Preview|null>(null),[done,setDone]=useState(false),[resultTopicId,setResultTopicId]=useState<string|null>(null);
 useEffect(()=>{dialog.current?.showModal();let active=true;void apiFetch<{clientId:string|null}>('/api/teacher/forms/config').then(async c=>{if(c.clientId)await loadGoogleFormsClient();if(active)setClientId(c.clientId);}).catch(e=>{if(active)setError(e.message);});return()=>{active=false;dialog.current?.close();};},[]);
 const parsedPreview=canEditLink?parseGoogleFormId(formInput):{id:topic.formId,isResponderLink:false};
 function close(){if(busy)return;if(linkedChanged.current&&!done)onSaved();onClose();}
 async function read(){
  if(!clientId)return;
  const parsed=canEditLink?parseGoogleFormId(formInput):{id:topic.formId,isResponderLink:false};
  if(parsed.isResponderLink){setError('Link chia sẻ làm bài (.../viewform) không đọc được đáp án. Hãy dán link chỉnh sửa (.../forms/d/.../edit).');return;}
  if(!parsed.id){setError('Hãy dán link chỉnh sửa Google Forms hợp lệ trước khi đọc.');return;}
  setBusy(true);setError('');setPreview(null);
  try{
   // Call OAuth immediately inside the click handler before any await fetch to avoid Chrome popup blocking.
   const accessToken=await authorizeForms(clientId);
   if(canEditLink&&parsed.id!==savedFormId.current){
    let version=versionRef.current;
    if(!version){
     const bank=await apiFetch<QuestionBankCatalog>('/api/teacher/question-bank');
     version=bank.tests.find(item=>item.id===topic.id)?.version;
    }
    if(!version)throw Error('Chưa lấy được phiên bản bộ đề để lưu link Forms. Hãy tải lại trang.');
    const updated=await apiFetch<{version?:number}>('/api/teacher/question-bank/tests/'+encodeURIComponent(topic.id),{method:'PUT',body:JSON.stringify({requestId:crypto.randomUUID(),version,formId:parsed.id})});
    savedFormId.current=parsed.id;
    versionRef.current=typeof updated?.version==='number'?updated.version:version+1;
    linkedChanged.current=true;
   }
   const value=await apiFetch<Preview>(`/api/teacher/topics/${encodeURIComponent(topic.id)}/forms/preview`,{method:'POST',body:JSON.stringify({accessToken})});
   setPreview(value);
  }catch(e){setError((e as Error).message);}finally{setBusy(false);}
 }
 async function commit(){if(!preview?.preview)return;setBusy(true);setError('');try{const result=await apiFetch<{topicId?:string}>(`/api/teacher/topics/${encodeURIComponent(topic.id)}/forms/commit`,{method:'POST',body:JSON.stringify({preview:preview.preview})});setResultTopicId(typeof result?.topicId==='string'?result.topicId:null);setDone(true);onSaved();}catch(e){setError((e as Error).message);}finally{setBusy(false);}}
 return <dialog ref={dialog} className="roster-dialog forms-import-dialog" aria-labelledby="forms-import-title" onCancel={e=>{e.preventDefault();close();}}>
  <div className="roster-dialog-header"><div><p className="forms-eyebrow">NHẬP CÂU HỎI</p><h2 id="forms-import-title">Google Forms → {topic.title}</h2></div><Button variant="ghost" size="sm" aria-label="Đóng nhập Forms" disabled={busy} onClick={close}><X size={20}/></Button></div>
  {canEditLink?<div className="forms-link-box"><label className="forms-link-field">Link chỉnh sửa Google Forms<input aria-label="Link Google Forms" placeholder="https://docs.google.com/forms/d/.../edit" value={formInput} disabled={busy||done} onChange={e=>{setFormInput(e.target.value);setError('');}}/></label><div className="forms-link-help"><span>Dán link chỉnh sửa (.../forms/d/.../edit), không dùng link chia sẻ làm bài (.../viewform).</span>{parsedPreview.id&&<a href={'https://docs.google.com/forms/d/'+encodeURIComponent(parsedPreview.id)+'/edit'} target="_blank" rel="noreferrer">Mở Form nguồn ↗</a>}</div></div>:<p className="forms-source">Nguồn Topic: <a href={'https://docs.google.com/forms/d/'+encodeURIComponent(topic.formId||'')+'/edit'} target="_blank" rel="noreferrer">Mở Form nguồn ↗</a></p>}
  {error&&<p role="alert" className="form-error">{error}</p>}
  {clientId===undefined&&!error&&<p role="status">Đang chuẩn bị kết nối Google…</p>}
  {clientId===null&&<div className="forms-setup"><h3>Chưa cấu hình kết nối Google</h3><p>Cần bật Google Forms API và khai báo OAuth client cho địa chỉ web này một lần. Sau khi cấu hình, giáo viên chọn tài khoản có quyền chỉnh sửa Form để nhập.</p></div>}
  {done?<div className="forms-complete" role="status"><h3>Đã nhập {preview?.questions.length} câu</h3><p>{preview?.copied?'Bản riêng của bạn đã được lưu. ':' '}Bộ đề đang chờ kiểm tra trước khi mở cho học sinh.</p><div style={{display:'flex',gap:10,flexWrap:'wrap'}}>{resultTopicId&&resultTopicId!==topic.id&&onOpenTopic&&<Button onClick={()=>onOpenTopic(resultTopicId)}>Mở bản riêng vừa nhập</Button>}<Button variant={resultTopicId&&resultTopicId!==topic.id&&onOpenTopic?'outline':'default'} onClick={close}>Đóng</Button></div></div>:<>
   {clientId&&<div className="forms-connect"><p>Chọn tài khoản Google có quyền chỉnh sửa Form. Hệ thống chỉ xin quyền đọc nội dung Forms.</p>{topic.kind==='shared'&&<p className="roster-hint">Với giáo viên, nhập từ kho chung sẽ lưu thành bản riêng.</p>}<Button variant={preview?'outline':'default'} disabled={busy} onClick={()=>void read()}>{preview?<RefreshCw size={16}/>:<Download size={16}/>} {preview?'Đọc lại Forms':'Kết nối Google và đọc Forms'}</Button></div>}
   {busy&&<p role="status">Đang xử lý, vui lòng giữ cửa sổ này…</p>}
   {preview&&<section className="forms-preview"><header><h3>{preview.sourceTitle}</h3><p>{preview.questions.length} câu · {preview.rawTotal} điểm gốc · {preview.media} ảnh</p>{preview.skippedIdentity>0&&<small>Đã nhận diện {preview.skippedIdentity} câu thông tin học sinh do hệ thống tự điền.</small>}</header>
    {!!preview.issues.length&&<div className="forms-issues"><h4>Cần xử lý trước khi nhập</h4><ul>{preview.issues.map((i,n)=><li key={n}>{i.itemId&&`Mục ${i.itemId}: `}{i.message}</li>)}</ul></div>}
    <ol className="forms-questions">{preview.questions.map((q,n)=><li key={q.legacyId+'-'+n}><div className="forms-question-meta"><span>Câu {n+1} · {q.qtype==='grid'?'Câu bảng':q.qtype==='cb'?'Chọn nhiều':'Chọn một'}</span><b>{q.points} điểm{q.required?' · Bắt buộc':' · Không bắt buộc'}</b></div><p className="forms-question-body">{q.body}</p>{q.image&&<img src={q.image} alt={'Ảnh câu '+(n+1)} referrerPolicy="no-referrer"/>}<ul>{q.options.map((o,j)=><li key={j}>{o.text}{o.image&&<img src={o.image} alt={'Ảnh lựa chọn '+(j+1)} referrerPolicy="no-referrer"/>}</li>)}</ul>{q.rows?<table><thead><tr><th>Dòng</th><th>Đáp án</th><th>Điểm</th></tr></thead><tbody>{q.rows.map(r=><tr key={r.sourceId}><td>{r.text}</td><td>{r.correct||'Thiếu đáp án'}</td><td>{r.points}</td></tr>)}</tbody></table>:<p className="forms-answer">Đáp án: {q.answer.map(i=>q.options[i]?.text).join(' · ')||'Chưa có'}</p>}</li>)}</ol>
    {preview.preview&&!preview.issues.length&&<footer><p>Bản nhập sẽ thay câu hỏi trong bộ đề đích. Các lượt làm đã bắt đầu giữ phiên bản cũ.</p><Button disabled={busy} onClick={()=>void commit()}>Xác nhận nhập {preview.questions.length} câu</Button></footer>}
   </section>}
  </>}
 </dialog>;
}
