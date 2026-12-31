import {useEffect,useRef,useState} from 'react';
import {Download,Printer,X} from 'lucide-react';
import {Button} from './ui/button';
import {apiFetch,ApiError} from '../lib/api';
import {parseStudentLine,sortClasses} from '../../../../packages/shared/src/students';
import {buildSchoolTree,formatClassOptionLabel,type SchoolRecord,type TeacherClass,type TeacherStudent,type TeacherUserRecord} from '../../../../packages/shared/src/teacherCatalog';
import './roster-dialog.css';
export type RosterAction={kind:'class.create'}|{kind:'class.edit'|'class.delete';cls:TeacherClass}|{kind:'student.create';classId?:string;enrolledOn?:string}|{kind:'student.edit'|'student.delete'|'student.reset';student:TeacherStudent};
interface PinRow{id:string;fullName:string;classId:string;pin:string}
interface AddedResponse{added:{id:string;fullName:string;pin:string;note:string}[];names?:{id:string;fullName:string}[]}
export default function RosterDialog({action,classes,schools,defaultSchoolId,teachers,currentUserId,isAdmin,onClose,onSaved}:{action:RosterAction;classes:TeacherClass[];schools?:SchoolRecord[];defaultSchoolId?:string;teachers?:TeacherUserRecord[];currentUserId?:string;isAdmin?:boolean;onClose:()=>void;onSaved:()=>void}){
 const cls='cls'in action?action.cls:null,student='student'in action?action.student:null;
 const assignableSchools=(schools||[]).filter(s=>isAdmin||s.assigned!==false);
 const schoolTree=buildSchoolTree(assignableSchools);
 const assignableTeachers=(teachers||[]).filter(t=>t.role!=='admin'||(cls&&t.id===cls.teacherId));
 const [name,setName]=useState(cls?.name||student?.fullName||''),[grade,setGrade]=useState(cls?.grade||4),[note,setNote]=useState(cls?.note||student?.note||''),[birthDate,setBirthDate]=useState(student?.birthDate||'');
 const [schoolId,setSchoolId]=useState(()=>cls?.schoolId||defaultSchoolId||assignableSchools[0]?.id||'');
 const [teacherId,setTeacherId]=useState(()=>cls?.teacherId||assignableTeachers.find(t=>t.schoolIds.includes(cls?.schoolId||defaultSchoolId||assignableSchools[0]?.id||''))?.id||assignableTeachers[0]?.id||currentUserId||'');
 const orderedClasses=sortClasses(classes);
 const [classId,setClassId]=useState(action.kind==='student.create'?action.classId||orderedClasses[0]?.id||'':''),[text,setText]=useState('');
 const [busy,setBusy]=useState(false),[error,setError]=useState(''),[started,setStarted]=useState(false),[complete,setComplete]=useState(false),[offset,setOffset]=useState(0),[pins,setPins]=useState<PinRow[]>([]),[secured,setSecured]=useState(false);
 const [pinMode,setPinMode]=useState<'auto'|'custom'>('auto'),[customPin,setCustomPin]=useState('');
 const dialog=useRef<HTMLDialogElement>(null),requestId=useRef(crypto.randomUUID()),pending=useRef<{offset:number;requestId:string}|null>(null),savedPins=useRef<PinRow[]>([]);
 const labels={'class.create':'Thêm lớp','class.edit':'Sửa lớp','class.delete':'Xóa lớp','student.create':'Thêm học sinh','student.edit':'Sửa học sinh','student.delete':'Xóa học sinh','student.reset':'Cấp lại PIN'};
 const deleting=action.kind.endsWith('.delete'),adding=action.kind==='student.create',reset=action.kind==='student.reset',classForm=action.kind==='class.create'||action.kind==='class.edit';
 const valid=text.split(/\r?\n/).map(parseStudentLine).filter(s=>s!==null);
 useEffect(()=>{dialog.current?.showModal();return()=>dialog.current?.close();},[]);
 useEffect(()=>{if(!(pins.length&&!secured)&&!(started&&!complete))return;const warn=(event:BeforeUnloadEvent)=>{event.preventDefault();};window.addEventListener('beforeunload',warn);return()=>window.removeEventListener('beforeunload',warn);},[pins.length,secured,started,complete]);
 function changed(){requestId.current=crypto.randomUUID();}
 function close(){if(busy)return;if(((pins.length&&!secured)||(started&&!complete))&&!window.confirm('Bạn chưa lưu đủ PIN hoặc thao tác đang dở. Đóng cửa sổ sẽ xóa thông tin PIN đang giữ tại đây. Tiếp tục?'))return;onClose();}
 async function submit(){
  if(adding&&(!classId||!valid.length))return;setError('');setBusy(true);
  try{
   if(adding){
    setStarted(true);let next=offset;
    do{
     const batch=pending.current??{offset:next,requestId:crypto.randomUUID()};pending.current=batch;
     const result=await apiFetch<AddedResponse>(`/api/teacher/classes/${classId}/students`,{method:'POST',body:JSON.stringify({text,...batch,...(action.kind==='student.create'&&action.enrolledOn?{enrolledOn:action.enrolledOn}:{})})});
     for(const row of result.added)if(!savedPins.current.some(p=>p.id===row.id))savedPins.current.push({...row,classId});
     for(const row of savedPins.current){const latest=result.names?.find(n=>n.id===row.id);if(latest)row.fullName=latest.fullName;}
     setPins([...savedPins.current]);setSecured(false);next=Math.min(valid.length,next+5);setOffset(next);pending.current=null;
    }while(next<valid.length);
    setComplete(true);onSaved();
   }else{
    const body:Record<string,unknown>={requestId:requestId.current};let path='',method='POST';
    if(classForm){Object.assign(body,{name,khoi:grade,note,...(assignableSchools.length&&schoolId?{schoolId}:{}),...(isAdmin&&assignableTeachers.length&&teacherId?{teacherId}:{})});path='/api/teacher/classes'+(cls?'/'+cls.id:'');method=cls?'PUT':'POST';}
    else if(action.kind==='student.edit'){Object.assign(body,{fullName:name,note,birthDate:birthDate||null});path='/api/teacher/students/'+student!.id;method='PUT';}
    else if(deleting){path=cls?'/api/teacher/classes/'+cls.id:'/api/teacher/students/'+student!.id;method='DELETE';}
    else if(reset){if(pinMode==='custom')body.pin=customPin;path='/api/teacher/students/'+student!.id+'/pin/reset';}
    const result=await apiFetch<{pin?:string}>(path,{method,body:JSON.stringify(body)});
    if(reset){setPins([{id:student!.id,fullName:student!.fullName,classId:student!.classId,pin:result.pin!}]);setComplete(true);setSecured(pinMode==='custom');onSaved();}
    else{onSaved();onClose();}
   }
  }catch(e){setError(e instanceof Error?e.message:'Chưa lưu được. Hãy thử lại.');if(savedPins.current.length)onSaved();
   if(adding&&e instanceof ApiError&&e.status===400&&!savedPins.current.length){setStarted(false);pending.current=null;}
  }finally{setBusy(false);}
 }
 async function download(){setBusy(true);try{
  const {default:write}=await import('write-excel-file/browser');const values=[['Lớp','Họ và tên','PIN'],...pins.map(p=>[classes.find(c=>c.id===p.classId)?.name||'',p.fullName,p.pin])];
  const blob=await write(values.map(row=>row.map(value=>({type:String,value,format:'@'}))),{sheet:'PIN moi',columns:[{width:20},{width:40},{width:12}]}).toBlob();
  const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='IC3_PIN_moi.xlsx';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);setSecured(true);
 }catch{setError('Chưa tạo được file PIN. Giữ cửa sổ và thử lại.');}finally{setBusy(false);}}
 return <dialog ref={dialog} className="roster-dialog" aria-labelledby="roster-title" onCancel={e=>{e.preventDefault();close();}}>
  <div className="roster-dialog-header"><h2 id="roster-title">{labels[action.kind]}</h2><Button variant="ghost" size="sm" aria-label="Đóng quản lý" disabled={busy} onClick={close}><X size={19}/></Button></div>
  {error&&<p role="alert" className="form-error">{error}{adding&&started?' Các lô đã lưu được giữ lại; bấm Thử lại để nhập tiếp.':''}</p>}
  {!complete&&<form className="roster-form" onSubmit={e=>{e.preventDefault();void submit();}}>
   {classForm&&<>{assignableSchools.length>0&&<label>Trường / Cơ sở<select aria-label="Trường / Cơ sở" value={schoolId} disabled={busy} onChange={e=>{setSchoolId(e.target.value);changed();}}>{schoolTree.map(s=><option key={s.id} value={s.id}>{s.isBranch?`└ ${s.name}`:s.name}</option>)}</select></label>}{isAdmin&&!!assignableTeachers.length&&<label>Giáo viên phụ trách<select aria-label="Giáo viên phụ trách" value={teacherId} disabled={busy} onChange={e=>{setTeacherId(e.target.value);changed();}}>{assignableTeachers.map(t=><option key={t.id} value={t.id}>{t.displayName} (@{t.username}{t.role==='admin'?' · Quản trị':''})</option>)}</select></label>}<label>Tên lớp<input aria-label="Tên lớp" maxLength={20} required value={name} disabled={busy} placeholder="Ví dụ: 4.G3469" onChange={e=>{setName(e.target.value);changed();}}/></label><label>Khối<select aria-label="Khối" value={grade} disabled={busy} onChange={e=>{setGrade(Number(e.target.value));changed();}}>{[3,4,5].map(g=><option value={g} key={g}>Khối {g}</option>)}</select></label><label>Ghi chú<textarea aria-label="Ghi chú" maxLength={1000} value={note} disabled={busy} onChange={e=>{setNote(e.target.value);changed();}}/></label><p className="roster-hint">Chế độ đăng nhập học sinh (Điểm danh / Mã PIN / Tự do) được thiết lập tại Hệ thống → Đăng nhập.</p></>}
   {adding&&<><label>Lớp<select aria-label="Lớp nhận học sinh" value={classId} disabled={busy||started||(action.kind==='student.create'&&!!action.enrolledOn)} onChange={e=>setClassId(e.target.value)}><option value="">Chọn lớp</option>{orderedClasses.map(c=><option key={c.id} value={c.id}>{formatClassOptionLabel(c,orderedClasses)}</option>)}</select></label>{!classes.length&&<p className="roster-hint">Tạo hoặc Import lớp trong mục Lớp học trước.</p>}<label>Danh sách học sinh<textarea aria-label="Danh sách học sinh" value={text} disabled={busy||started} rows={7} placeholder={'Mỗi em một dòng: Họ tên ; Ngày sinh (tuỳ chọn) ; Ghi chú\nNguyễn An ; 15/08/2016 ; Ghép 3\nTrần Bình'} onChange={e=>setText(e.target.value)}/></label>{action.kind==='student.create'&&action.enrolledOn&&<p className="roster-hint">Em được tính là vào học từ ngày {action.enrolledOn.split('-').reverse().join('/')}.</p>}<p className="roster-hint"><b>{valid.length} dòng hợp lệ</b> · Mỗi em sẽ có PIN riêng. Tên trùng được thêm A/B/C theo thứ tự.</p>{started&&<p role="status">Đã lưu {offset}/{valid.length} học sinh</p>}</>}
   {action.kind==='student.edit'&&<><label>Họ và tên<input aria-label="Họ và tên" required maxLength={120} value={name} disabled={busy} onChange={e=>{setName(e.target.value);changed();}}/></label><label>Ngày sinh<input aria-label="Ngày sinh" type="date" value={birthDate} disabled={busy} onChange={e=>{setBirthDate(e.target.value);changed();}}/></label><label>Ghi chú<textarea aria-label="Ghi chú" value={note} maxLength={1000} disabled={busy} onChange={e=>{setNote(e.target.value);changed();}}/></label><p className="roster-hint">Đổi tên, ngày sinh hoặc ghi chú giữ nguyên PIN và lịch sử của học sinh.</p></>}
   {deleting&&<p className="roster-confirm-text">Xóa <b>{cls?.name||student?.fullName}</b>{cls?' và danh sách học sinh trong lớp':''}? Hồ sơ đã có bài nộp hoặc điểm danh sẽ được giữ lại và không thể xóa.</p>}
   {reset&&<><p className="roster-confirm-text">Chỉ cấp lại PIN cho <b>{student?.fullName}</b>. PIN cũ hết hiệu lực. PIN cũ không thể xem lại; các học sinh khác giữ nguyên PIN.</p>
    <fieldset className="pin-mode-group">
     <legend>Cách đặt mã PIN</legend>
     <div className={'pin-mode-card'+(pinMode==='auto'?' is-selected':'')}>
      <label className="pin-mode-option"><input type="radio" name="single-pin-mode" checked={pinMode==='auto'} disabled={busy} onChange={()=>{setPinMode('auto');changed();}}/><span><b>Sinh PIN ngẫu nhiên (tự động)</b><small>Hệ thống tự tạo mã PIN 4 số khác mã cũ.</small></span></label>
     </div>
     <div className={'pin-mode-card'+(pinMode==='custom'?' is-selected':'')}>
      <label className="pin-mode-option"><input type="radio" name="single-pin-mode" checked={pinMode==='custom'} disabled={busy} onChange={()=>{setPinMode('custom');changed();}}/><span><b>Tự nhập mã PIN (4 số)</b><small>Giáo viên tự chọn mã PIN dễ nhớ cho học sinh.</small></span></label>
      {pinMode==='custom'&&<div className="pin-custom-body"><label className="pin-custom-field">Mã PIN 4 số<input className="pin-custom-input" aria-label="Mã PIN 4 số" inputMode="numeric" autoComplete="off" maxLength={4} placeholder="Ví dụ: 1234" value={customPin} disabled={busy} onChange={e=>{setCustomPin(e.target.value.replace(/\D/g,'').slice(0,4));changed();}}/></label>{customPin.length>0&&customPin.length<4&&<p className="roster-hint">Mã PIN cần nhập đủ 4 chữ số.</p>}</div>}
     </div>
    </fieldset>
   </>}
   <Button type="submit" disabled={busy||(adding&&(!classId||!valid.length))||(reset&&pinMode==='custom'&&!/^\d{4}$/.test(customPin))}>{busy?'Đang lưu…':deleting?'Xác nhận xóa':reset?'Xác nhận cấp PIN mới':adding&&started?'Thử lại, nhập tiếp':action.kind.endsWith('.edit')?'Lưu thay đổi':labels[action.kind]}</Button>
  </form>}
  {!!pins.length&&<section className="pin-result"><div className="pin-print-sheet"><h3>PIN cho {pins.length} học sinh</h3><p>PIN chỉ hiển thị trong phiên này. Lưu/in và cấp riêng cho từng em.</p><table><thead><tr><th>Lớp</th><th>Họ và tên</th><th>PIN mới</th></tr></thead><tbody>{pins.map(p=><tr key={p.id}><td>{classes.find(c=>c.id===p.classId)?.name}</td><td>{p.fullName}</td><td className="pin-value">{p.pin}</td></tr>)}</tbody></table></div><div className="pin-actions"><Button disabled={busy} onClick={()=>void download()}><Download size={16}/>Tải PIN Excel</Button><Button variant="outline" disabled={busy} onClick={()=>window.print()}><Printer size={16}/>In PIN</Button></div>{complete&&<p className="roster-success">Đã lưu thành công.</p>}</section>}
 </dialog>;
}
