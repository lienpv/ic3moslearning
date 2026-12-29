import {useEffect,useRef,useState} from 'react';
import {FileSpreadsheet,Download,Upload,X,CheckCircle2} from 'lucide-react';
import {Button} from './ui/button';
import {apiFetch} from '../lib/api';
import {parseImportWorkbook,type WorkbookSheet,type ImportData,type ImportIssue,type ImportScope} from '../../../../packages/shared/src/excelImport';
import {buildSchoolTree,type SchoolRecord} from '../../../../packages/shared/src/teacherCatalog';
import './excel-import.css';
interface Preview{issues:ImportIssue[];counts:{newClasses:number;newStudents:number;existingStudents:number;newTopics:number};students:{className:string;externalId:string;fullName:string}[]}
interface ResultStudent{id:string;className:string;externalId:string;fullName:string;created:boolean}
interface PinRow extends ResultStudent{pin:string}
interface Batch{offset:number;requestId:string;pins:string[]}
function generatePin(){let n:number;do{n=crypto.getRandomValues(new Uint32Array(1))[0];}while(n>=4294960000);return String(n%10000).padStart(4,'0');}
export default function ExcelImportPanel({onClose,onImported,scope='all',existingClasses=[],schools=[],defaultSchoolId=''}:{onClose:()=>void;onImported:()=>void;scope?:ImportScope;existingClasses?:{name:string;grade:number;schoolId?:string}[];schools?:SchoolRecord[];defaultSchoolId?:string}){
 const assignableSchools=schools.filter(s=>s.assigned!==false);
 const schoolTree=buildSchoolTree(assignableSchools);
 const [schoolId,setSchoolId]=useState(()=>defaultSchoolId&&assignableSchools.some(s=>s.id===defaultSchoolId)?defaultSchoolId:assignableSchools[0]?.id||'');
 const scopedExisting=schoolId?existingClasses.filter(c=>!c.schoolId||c.schoolId===schoolId):existingClasses;
 const feature={all:'dữ liệu',classes:'lớp học',students:'học sinh',topics:'bộ đề'}[scope];
 const template={all:'IC3_Import_v1.xlsx',classes:'IC3_LopHoc.xlsx',students:'IC3_HocSinh.xlsx',topics:'IC3_BoDe.xlsx'}[scope];
 const dialog=useRef<HTMLDialogElement>(null),fileInput=useRef<HTMLInputElement>(null);
 const [sheets,setSheets]=useState<WorkbookSheet[]|null>(null),[data,setData]=useState<ImportData|null>(null),[preview,setPreview]=useState<Preview|null>(null),[issues,setIssues]=useState<ImportIssue[]>([]);
 const [busy,setBusy]=useState(false),[error,setError]=useState(''),[fileName,setFileName]=useState(''),[offset,setOffset]=useState(0),[started,setStarted]=useState(false),[done,setDone]=useState(false),[pins,setPins]=useState<PinRow[]>([]),[downloaded,setDownloaded]=useState(false);
 const pending=useRef<Batch|null>(null),savedPins=useRef<PinRow[]>([]);
 useEffect(()=>{dialog.current?.showModal();return()=>dialog.current?.close();},[]);
 useEffect(()=>{if(!(started&&!done)&&!(pins.length&&!downloaded))return;const warn=(event:BeforeUnloadEvent)=>{event.preventDefault();};window.addEventListener('beforeunload',warn);return()=>window.removeEventListener('beforeunload',warn);},[started,done,pins.length,downloaded]);
 async function choose(file:File|undefined){
  if(!file)return;setError('');setIssues([]);setPreview(null);setData(null);setSheets(null);setFileName(file.name);setBusy(true);
  try{
   if(!/\.xlsx$/i.test(file.name)||file.size>2*1024*1024)throw Error('Chọn file .xlsx tối đa 2 MB theo mẫu.');
   const {default:read}=await import('read-excel-file/browser');const workbook=await read(file);
   const parsed=parseImportWorkbook(workbook,{scope,existingClasses:scopedExisting});setSheets(workbook);setData(parsed.data);setIssues(parsed.issues);
   if(!parsed.issues.length){const result=await apiFetch<Preview>('/api/teacher/import/preview',{method:'POST',body:JSON.stringify({sheets:workbook,scope,...(schoolId&&scope!=='topics'?{schoolId}:{})})});setPreview(result);setIssues(result.issues);}
  }catch(e){setError(e instanceof Error?e.message:'Không đọc được tệp. Hãy dùng mẫu .xlsx.');}finally{setBusy(false);}
 }
 async function commit(){
  if(!sheets||!data||!preview||issues.length)return;setBusy(true);setStarted(true);setError('');let next=offset;
  try{
   do{
    const batch=pending.current??{offset:next,requestId:crypto.randomUUID(),pins:data.students.slice(next,next+5).map(()=>generatePin())};pending.current=batch;
    const result=await apiFetch<{students:ResultStudent[]}>('/api/teacher/import/commit',{method:'POST',body:JSON.stringify({sheets,scope,...batch,...(schoolId&&scope!=='topics'?{schoolId}:{})})});
    const previousCount=savedPins.current.length;
    result.students.forEach((student,index)=>{if(student.created&&!savedPins.current.some(s=>s.id===student.id))savedPins.current.push({...student,pin:batch.pins[index]});});
    if(savedPins.current.length>previousCount)setDownloaded(false);
    setPins([...savedPins.current]);next=Math.min(data.students.length,next+5);setOffset(next);pending.current=null;
   }while(next<data.students.length);
   setDone(true);onImported();
  }catch(e){setError((e instanceof Error?e.message:'Nhập chưa hoàn tất.')+' Các lô đã nhập được giữ lại. Bấm Thử lại để gửi tiếp.');}finally{setBusy(false);}
 }
 async function download(){
  setBusy(true);setError('');try{
   const {default:write}=await import('write-excel-file/browser');
   const values=[['Mã lớp','Mã học sinh','Họ và tên','PIN'],...pins.map(s=>[s.className,s.externalId,s.fullName,s.pin])];
   const blob=await write(values.map(row=>row.map(value=>({type:String,value,format:'@'}))),{sheet:'PIN moi',columns:[{width:18},{width:20},{width:36},{width:12}]}).toBlob();
   const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='IC3_PIN_moi.xlsx';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);setDownloaded(true);
  }catch{setError('Chưa tạo được file PIN. Giữ cửa sổ này và thử tải lại.');}finally{setBusy(false);}
 }
 function close(){if(busy)return;if(((pins.length&&!downloaded)||(started&&!done))&&!window.confirm('Lượt nhập đang dở hoặc bạn chưa tải file PIN mới. Đóng cửa sổ sẽ xóa bản PIN đang giữ ở đây. Tiếp tục đóng?'))return;onClose();}
 return <dialog ref={dialog} className="import-dialog" aria-labelledby="import-title" onCancel={event=>{event.preventDefault();close();}}>
  <div className="import-header"><span className="import-symbol"><FileSpreadsheet size={25}/></span><div><span className="import-eyebrow">NHẬP {feature.toLocaleUpperCase('vi')}</span><h2 id="import-title">Nhập {feature} từ Excel</h2></div><Button variant="ghost" size="sm" aria-label="Đóng nhập Excel" disabled={busy} onClick={close}><X size={20}/></Button></div>
  <p className="import-intro">{scope==='classes'?'Nhập lớp học, khối và ghi chú.':scope==='students'?'Nhập học sinh vào lớp đã có. Học sinh hiện có giữ nguyên PIN.':scope==='topics'?'Nhập danh mục bộ đề và link chỉnh sửa Google Forms. Câu hỏi và đáp án sẽ lấy từ Forms.':'Nhập lớp, học sinh và danh mục bộ đề. Câu hỏi và đáp án sẽ lấy từ Google Forms.'}</p>
  {!started&&scope!=='topics'&&assignableSchools.length>1&&<label className="roster-form" style={{marginBottom:12}}><span>Trường / Cơ sở</span><select aria-label="Trường / Cơ sở nhập Excel" value={schoolId} disabled={busy} onChange={e=>{setSchoolId(e.target.value);setPreview(null);setData(null);setSheets(null);setIssues([]);setFileName('');}}>{schoolTree.map(s=><option key={s.id} value={s.id}>{s.isBranch?`└ ${s.name}`:s.name}</option>)}</select></label>}
  {!started&&<div className="import-upload"><a className="import-template" href={'/templates/'+template} download><Download size={17}/>Tải file mẫu Excel</a><label className="import-file"><Upload size={22}/><b>{busy?'Đang kiểm tra…':fileName||'Chọn file Excel đã điền'}</b><span>.xlsx · tối đa 2 MB · 2000 dòng</span><input ref={fileInput} type="file" accept=".xlsx" aria-label="Chọn file Excel" disabled={busy} onChange={e=>void choose(e.target.files?.[0])}/></label></div>}
  {error&&<p role="alert" className="form-error">{error}</p>}
  {!!issues.length&&<div className="import-issues" role="alert"><h3>Cần sửa {issues.length} lỗi trước khi nhập</h3><ul>{issues.slice(0,100).map((issue,i)=><li key={i}><b>{issue.sheet} · dòng {issue.row}{issue.column?' · '+issue.column:''}</b><span>{issue.message}</span></li>)}</ul>{issues.length>100&&<p>Hiển thị 100 lỗi đầu. Sửa file và chọn lại để kiểm tra tiếp.</p>}</div>}
  {preview&&!issues.length&&data&&<>
   <div className="import-counts">{(scope==='all'||scope==='classes')&&<span><b>{preview.counts.newClasses}</b> lớp mới</span>}{(scope==='all'||scope==='students')&&<><span><b>{preview.counts.newStudents}</b> học sinh mới</span><span><b>{preview.counts.existingStudents}</b> giữ PIN hiện có</span></>}{(scope==='all'||scope==='topics')&&<span><b>{preview.counts.newTopics}</b> bộ đề mới</span>}</div>
   {!started&&<p className="import-note">Đã có cùng mã: giữ danh tính và PIN, cập nhật ghi chú lớp/học sinh và thông tin danh mục đề. Không xóa dữ liệu vắng trong file.</p>}
   {!!data.students.length&&<details className="import-details"><summary>Xem danh sách {data.students.length} học sinh</summary><div className="import-table-wrap"><table><thead><tr><th>Lớp</th><th>Mã học sinh</th><th>Họ và tên hiển thị</th></tr></thead><tbody>{preview.students.slice(0,100).map(s=><tr key={s.className+'-'+s.externalId}><td>{s.className}</td><td>{s.externalId}</td><td>{s.fullName}</td></tr>)}</tbody></table></div>{data.students.length>100&&<p>Hiển thị 100 học sinh đầu.</p>}</details>}
   {!!data.topics.length&&<details className="import-details"><summary>Xem danh mục {data.topics.length} bộ đề</summary><div className="import-table-wrap"><table><thead><tr><th>Mã đề</th><th>Khối</th><th>Chủ đề / Bộ đề</th></tr></thead><tbody>{data.topics.map(t=><tr key={t.externalId}><td>{t.externalId}</td><td>{t.grade}</td><td>{t.subject} / {t.title}<br/><a href={'https://docs.google.com/forms/d/'+t.formId+'/edit'} target="_blank" rel="noreferrer">Mở Google Forms ↗</a></td></tr>)}</tbody></table></div></details>}
   {!!data.topics.length&&<div className="import-forms"><BookForms/><div><b>{data.topics.length} bộ đề liên kết Google Forms</b><p>Bộ đề mới ở trạng thái “Chờ dữ liệu Forms”. Sau khi nhập câu hỏi và đáp án, hệ thống kiểm tra trước khi mở cho học sinh.</p></div></div>}
   {started&&<div className="import-progress" role="status"><progress value={done?Math.max(1,data.students.length):offset} max={Math.max(1,data.students.length)}/><span>{done?'Đã nhập xong':`Đã lưu ${offset}/${data.students.length} học sinh`}</span></div>}
   {done?<p className="import-success"><CheckCircle2 size={20}/>Nhập dữ liệu thành công. Danh sách đã cập nhật.</p>:<Button className="import-confirm" disabled={busy} onClick={()=>void commit()}>{busy?'Đang nhập…':started?'Thử lại, nhập tiếp':'Xác nhận nhập dữ liệu'}</Button>}
  </>}
  {!!pins.length&&<div className="import-pin"><div><b>PIN cho {pins.length} học sinh vừa tạo</b><p>Chỉ học sinh mới được cấp PIN. Lưu file này riêng và gửi từng em.</p></div><Button disabled={busy} onClick={()=>void download()}><Download size={16}/>{downloaded?'Tải lại file PIN':'Tải file PIN mới'}</Button></div>}
  {!fileName&&!started&&<p className="import-note">{scope==='students'?'Điền sheet HocSinh; mã lớp phải khớp lớp đã tạo trong mục Lớp học.':scope==='classes'?'Điền sheet LopHoc trong file mẫu riêng của chức năng này.':scope==='topics'?'Điền sheet BoDe. Dùng link chỉnh sửa Forms dạng docs.google.com/forms/d/…/edit.':'Bắt đầu với các sheet LopHoc, HocSinh và BoDe trong mẫu.'}</p>}
 </dialog>;
}
function BookForms(){return <FileSpreadsheet size={22} aria-hidden="true"/>;}
