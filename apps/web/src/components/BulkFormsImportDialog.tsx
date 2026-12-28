import {useEffect,useMemo,useRef,useState} from 'react';
import {AlertTriangle,CheckCircle2,Download,RefreshCw,Square,X,XCircle} from 'lucide-react';
import type {BankTest} from '../../../../packages/shared/src/questionBank';
import type {FormIssue,FormQuestion} from '../../../../supabase/functions/api/forms/normalize';
import {apiFetch} from '../lib/api';
import {authorizeForms,loadGoogleFormsClient} from '../lib/googleForms';
import {Button} from './ui/button';
import './forms-import.css';

interface PreviewResponse{
 preview:string|null;
 sourceTitle:string;
 copied:boolean;
 questions:FormQuestion[];
 issues:FormIssue[];
 rawTotal:number;
 skippedIdentity:number;
 media:number;
}

type ItemStatus='idle'|'running'|'done'|'blocked'|'error'|'stopped';

interface ItemResult{
 status:ItemStatus;
 message:string;
 issues?:FormIssue[];
 questions?:number;
 media?:number;
}

export default function BulkFormsImportDialog({tests,onClose,onSaved}:{tests:BankTest[];onClose:()=>void;onSaved:()=>void}){
 const dialog=useRef<HTMLDialogElement>(null);
 const stopRef=useRef(false);

 const eligible=useMemo(()=>{
  return tests
   .filter(t=>t.canEdit&&!!t.formId)
   .slice()
   .sort((a,b)=>{
    if(a.grade!==b.grade)return a.grade-b.grade;
    return (a.externalId||a.id).localeCompare(b.externalId||b.id,'vi',{numeric:true});
   });
 },[tests]);

 const [selectedIds,setSelectedIds]=useState<string[]>(()=>eligible.filter(t=>t.questions===0).map(t=>t.id));
 const [clientId,setClientId]=useState<string|null|undefined>();
 const [error,setError]=useState('');
 const [running,setRunning]=useState(false);
 const [progress,setProgress]=useState<{current:number;total:number;currentTitle:string}|null>(null);
 const [results,setResults]=useState<Record<string,ItemResult>>({});

 useEffect(()=>{
  dialog.current?.showModal();
  let active=true;
  void apiFetch<{clientId:string|null}>('/api/teacher/forms/config')
   .then(async config=>{
    if(config.clientId)await loadGoogleFormsClient();
    if(active)setClientId(config.clientId);
   })
   .catch(err=>{
    if(active)setError(err instanceof Error?err.message:'Chưa chuẩn bị được kết nối Google.');
   });
  return()=>{
   active=false;
   dialog.current?.close();
  };
 },[]);

 function close(){
  if(running)return;
  onClose();
 }

 function toggleId(id:string,checked:boolean){
  setSelectedIds(current=>{
   if(checked)return current.includes(id)?current:[...current,id];
   return current.filter(item=>item!==id);
  });
 }

 const pendingEmptyIds=useMemo(
  ()=>eligible.filter(t=>t.questions===0&&results[t.id]?.status!=='done').map(t=>t.id),
  [eligible,results],
 );

 const retryIds=useMemo(
  ()=>eligible.filter(t=>{
   const st=results[t.id]?.status;
   return st==='error'||st==='stopped';
  }).map(t=>t.id),
  [eligible,results],
 );

 const summary=useMemo(()=>{
  let done=0,blocked=0,failed=0,stopped=0;
  for(const item of Object.values(results)){
   if(item.status==='done')done++;
   else if(item.status==='blocked')blocked++;
   else if(item.status==='error')failed++;
   else if(item.status==='stopped')stopped++;
  }
  return {done,blocked,failed,stopped,total:done+blocked+failed+stopped};
 },[results]);

 async function runBatch(targetIds:string[]){
  if(!clientId||running||!targetIds.length)return;
  const orderedIds=eligible.map(t=>t.id).filter(id=>targetIds.includes(id));
  if(!orderedIds.length)return;

  setError('');
  let accessToken:string;
  try{
   // Call OAuth synchronously inside the click handler before any await fetch to avoid popup blocking.
   accessToken=await authorizeForms(clientId);
  }catch(err){
   setError(err instanceof Error?err.message:'Chưa kết nối được tài khoản Google.');
   return;
  }

  setRunning(true);
  stopRef.current=false;
  let committedInRun=0;

  setResults(prev=>{
   const next={...prev};
   for(const id of orderedIds){
    next[id]={status:'idle',message:'Chờ xử lý'};
   }
   return next;
  });

  try{
   for(let i=0;i<orderedIds.length;i++){
    const id=orderedIds[i];
    const test=eligible.find(t=>t.id===id);
    if(!test)continue;

    if(stopRef.current){
     const remaining=orderedIds.slice(i);
     setResults(prev=>{
      const next={...prev};
      for(const remId of remaining){
       next[remId]={status:'stopped',message:'Đã dừng theo yêu cầu'};
      }
      return next;
     });
     break;
    }

    setProgress({current:i+1,total:orderedIds.length,currentTitle:test.title});
    setResults(prev=>({
     ...prev,
     [id]:{status:'running',message:'Đang đọc Google Forms & tải ảnh…'},
    }));

    try{
     const preview=await apiFetch<PreviewResponse>(
      `/api/teacher/topics/${encodeURIComponent(test.id)}/forms/preview`,
      {method:'POST',body:JSON.stringify({accessToken})},
     );

     if(preview.issues.length>0||!preview.preview){
      setResults(prev=>({
       ...prev,
       [id]:{
        status:'blocked',
        message:preview.issues.length?`Cần kiểm tra (${preview.issues.length} lỗi)`:'Không tạo được bản xem trước',
        issues:preview.issues,
       },
      }));
      continue;
     }

     setResults(prev=>({
      ...prev,
      [id]:{status:'running',message:`Đang lưu ${preview.questions.length} câu…`},
     }));

     await apiFetch(
      `/api/teacher/topics/${encodeURIComponent(test.id)}/forms/commit`,
      {method:'POST',body:JSON.stringify({preview:preview.preview})},
     );

     committedInRun++;
     setResults(prev=>({
      ...prev,
      [id]:{
       status:'done',
       message:`${preview.questions.length} câu · ${preview.media} ảnh`,
       questions:preview.questions.length,
       media:preview.media,
      },
     }));
    }catch(err){
     const msg=err instanceof Error?err.message:'Lỗi không xác định';
     setResults(prev=>({
      ...prev,
      [id]:{status:'error',message:msg},
     }));
     if(/hết hạn|đăng nhập lại/i.test(msg)){
      setError(msg);
      const remaining=orderedIds.slice(i+1);
      if(remaining.length){
       setResults(prev=>{
        const next={...prev};
        for(const remId of remaining){
         next[remId]={status:'stopped',message:'Tạm dừng do hết hạn phiên'};
        }
        return next;
       });
      }
      break;
     }
    }
   }
  }finally{
   setRunning(false);
   setProgress(null);
   if(committedInRun>0)onSaved();
  }
 }

 const progressPercent=progress?Math.round((progress.current/progress.total)*100):0;

 return (
  <dialog
   ref={dialog}
   className="roster-dialog forms-import-dialog bulk-forms-dialog"
   aria-labelledby="bulk-forms-title"
   onCancel={e=>{e.preventDefault();close();}}
  >
   <div className="roster-dialog-header">
    <div>
     <p className="forms-eyebrow">NHẬP HÀNG LOẠT</p>
     <h2 id="bulk-forms-title">Nhập nhiều bộ đề từ Google Forms</h2>
    </div>
    <Button variant="ghost" size="sm" aria-label="Đóng nhập hàng loạt" disabled={running} onClick={close}>
     <X size={20}/>
    </Button>
   </div>

   {error&&<p role="alert" className="form-error">{error}</p>}
   {clientId===undefined&&!error&&<p role="status">Đang chuẩn bị kết nối Google…</p>}
   {clientId===null&&(
    <div className="forms-setup">
     <h3>Chưa cấu hình kết nối Google</h3>
     <p>Cần bật Google Forms API và khai báo OAuth client cho địa chỉ web này một lần. Sau khi cấu hình, bạn có thể chọn tài khoản Google có quyền chỉnh sửa Form để nhập hàng loạt.</p>
    </div>
   )}

   {clientId&&(
    <>
     <p className="bulk-forms-intro">
      Chọn các bộ đề muốn nhập rồi bấm kết nối Google 1 lần duy nhất. Các bộ đề hợp lệ sẽ tự động tải ảnh và lưu vào ngân hàng đề; bộ đề có lỗi định dạng sẽ được liệt kê riêng để bạn kiểm tra.
     </p>

     <div className="bulk-forms-toolbar">
      <div className="bulk-forms-actions">
       <Button disabled={running||!selectedIds.length} onClick={()=>void runBatch(selectedIds)}>
        <Download size={16}/>
        Kết nối Google và nhập {selectedIds.length} bộ đề
       </Button>
       {running&&(
        <Button variant="outline" onClick={()=>{stopRef.current=true;}}>
         <Square size={14}/>
         Dừng lại
        </Button>
       )}
       {!running&&retryIds.length>0&&(
        <Button variant="outline" onClick={()=>void runBatch(retryIds)}>
         <RefreshCw size={15}/>
         Thử lại {retryIds.length} đề lỗi/chưa xong
        </Button>
       )}
      </div>

      <div className="bulk-forms-select-tools">
       <Button
        size="sm"
        variant="ghost"
        disabled={running}
        onClick={()=>setSelectedIds(pendingEmptyIds)}
       >
        Chọn chưa có câu hỏi ({pendingEmptyIds.length})
       </Button>
       <Button
        size="sm"
        variant="ghost"
        disabled={running}
        onClick={()=>setSelectedIds(eligible.map(t=>t.id))}
       >
        Chọn tất cả ({eligible.length})
       </Button>
       <Button
        size="sm"
        variant="ghost"
        disabled={running||!selectedIds.length}
        onClick={()=>setSelectedIds([])}
       >
        Bỏ chọn
       </Button>
      </div>
     </div>

     {running&&progress&&(
      <div className="bulk-forms-progress" role="status">
       <div className="bulk-forms-progress-text">
        <span>Đang xử lý {progress.current}/{progress.total}: <b>{progress.currentTitle}</b></span>
        <span>{progressPercent}%</span>
       </div>
       <div className="bulk-forms-bar" aria-hidden="true">
        <div className="bulk-forms-bar-fill" style={{width:`${progressPercent}%`}}/>
       </div>
      </div>
     )}

     {summary.total>0&&(
      <div className="bulk-forms-summary" role="status">
       <span className="bulk-pill done">Thành công: {summary.done}</span>
       <span className="bulk-pill blocked">Cần kiểm tra: {summary.blocked}</span>
       <span className="bulk-pill error">Lỗi: {summary.failed}</span>
       {summary.stopped>0&&<span className="bulk-pill stopped">Đã dừng: {summary.stopped}</span>}
      </div>
     )}

     <ul className="bulk-forms-list">
      {eligible.map(test=>{
       const checked=selectedIds.includes(test.id);
       const item=results[test.id];
       const status=item?.status||'idle';
       const code=test.externalId||test.id;
       return (
        <li key={test.id} className={`bulk-forms-row is-${status}`}>
         <div className="bulk-forms-row-main">
          <label className="bulk-forms-check">
           <input
            type="checkbox"
            checked={checked}
            disabled={running}
            onChange={e=>toggleId(test.id,e.target.checked)}
           />
           <span className="bulk-forms-meta">
            <b>{test.title}</b>
            <small>
             Mã: {code} · Khối {test.grade} · {test.questions} câu hiện tại
             {' · '}
             <a
              href={`https://docs.google.com/forms/d/${encodeURIComponent(test.formId!)}/edit`}
              target="_blank"
              rel="noreferrer"
              onClick={e=>e.stopPropagation()}
             >
              Mở Form ↗
             </a>
            </small>
           </span>
          </label>

          {item&&(
           <span className={`bulk-forms-status is-${status}`}>
            {status==='done'&&<CheckCircle2 size={15}/>}
            {status==='blocked'&&<AlertTriangle size={15}/>}
            {status==='error'&&<XCircle size={15}/>}
            {item.message}
           </span>
          )}
         </div>

         {status==='blocked'&&item?.issues&&item.issues.length>0&&(
          <ul className="bulk-forms-issues">
           {item.issues.map((issue,idx)=>(
            <li key={idx}>
             {issue.itemId?`Mục ${issue.itemId}: `:''}{issue.message}
            </li>
           ))}
          </ul>
         )}
        </li>
       );
      })}
     </ul>
    </>
   )}

   <footer className="bulk-forms-footer">
    <Button variant="outline" disabled={running} onClick={close}>Đóng</Button>
   </footer>
  </dialog>
 );
}
