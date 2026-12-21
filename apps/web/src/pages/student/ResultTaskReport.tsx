import {useState} from 'react';
import type {StudentTask} from '../../../../../packages/shared/src/tasks';
export default function ResultTaskReport({task,onReport,error}:{task:StudentTask;onReport:(no:number)=>Promise<void>;error?:string}){
 const [busy,setBusy]=useState(false);
 async function report(){if(busy||task.reported)return;setBusy(true);try{await onReport(task.no);}finally{setBusy(false);}}
 return <section className="study-result-report"><p>Em đã hoàn thành đủ nhiệm vụ bài học hôm nay!</p>{task.reported?<p className="task-reported">✓ Đã báo giáo viên{task.reportedAt?' lúc '+new Date(task.reportedAt).toLocaleTimeString('vi-VN',{hour:'2-digit',minute:'2-digit',timeZone:'Asia/Ho_Chi_Minh'}):''}</p>:<button className="study-red-button"disabled={busy}onClick={()=>void report()}>{busy?'Đang gửi...':'Báo giáo viên đã hoàn thành'}</button>}{error&&<p role="alert"className="form-error">{error}</p>}</section>;
}
