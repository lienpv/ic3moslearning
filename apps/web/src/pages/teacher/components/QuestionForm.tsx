import {useState,useRef,useEffect,type ClipboardEvent,type KeyboardEvent} from 'react';
import {Plus,X,Check,ArrowLeftRight} from 'lucide-react';
import type {QuestionDraft,TeacherQuestion} from '../../../lib/teacherContentClient';
import {editableQuestionIssue} from '../../../lib/teacherContentClient';
import {isValidHotRegion,type HotRegion} from '../../../../../../packages/shared/src';
import {apiFetch,ApiError} from '../../../lib/api';
import {Button} from '../../../components/ui/button';
import ImageUpload from './ImageUpload';
import RegionEditor from './RegionEditor';
import EditorDialog,{useEditorConfirm}from'./EditorDialog';

interface Props{
 initial?:TeacherQuestion;
 readOnly?:boolean;
 inline?:boolean;
 questionNumber?:number;
 onDirtyChange?:(dirty:boolean)=>void;
 onSave:(input:QuestionDraft,requestId:string)=>Promise<void>;
 onClose:(reload?:boolean)=>void;
}
interface FormRow{text:string;correctIndex:number;points:string}
interface MatchPair{left:string;right:string;points:string}

export default function QuestionForm(props:Props){
 const issue=props.initial?editableQuestionIssue(props.initial):null;
 if(issue){
  const content=<><p role="alert" className="form-error">{issue}</p><footer className="question-form-actions"><Button type="button" variant="outline" onClick={()=>props.onClose()}>Đóng</Button></footer></>;
  if(props.inline)return <article className="qf-card qf-card-active" role="region" aria-label="Chưa thể soạn câu hỏi">{content}</article>;
  return <EditorDialog title="Chưa thể soạn câu hỏi" onClose={()=>props.onClose()}>{content}</EditorDialog>;
 }
 return <EditableQuestionForm {...props}/>;
}

function EditableQuestionForm({initial,readOnly=false,inline=false,questionNumber,onDirtyChange,onSave,onClose}:Props){
 const {ask,confirmation}=useEditorConfirm(),dirty=useRef(false);
 const [qtype,setType]=useState<QuestionDraft['qtype']>(initial?.qtype||'mc');
 const [body,setBody]=useState(initial?.body||'');
 const [required,setRequired]=useState(initial?.required??true);
 const [image,setImage]=useState(initial?.image||null);
 const [options,setOptions]=useState(initial?.options.map(option=>({...option}))||[{text:'',image:null},{text:'',image:null}]);
 const [answer,setAnswer]=useState<number[]>(initial&&Array.isArray(initial.answer)?initial.answer:[]);
 const [hotRegion,setHotRegion]=useState<HotRegion|null>(initial&&isValidHotRegion(initial.answer)?initial.answer:null);
 const [points,setPoints]=useState(String(initial?.points??1));
 const [rows,setRows]=useState<FormRow[]>(initial?.rows?.map(row=>({text:row.text,correctIndex:initial.options.findIndex(option=>option.text===row.correct),points:String(row.points)}))||[{text:'',correctIndex:-1,points:'1'}]);
 const [matchPairs,setMatchPairs]=useState<MatchPair[]>(()=>initial?.qtype==='match'&&initial.rows?.length?initial.rows.map(row=>({left:row.text,right:row.correct,points:String(row.points)})):[{left:'',right:'',points:'1'},{left:'',right:'',points:'1'},{left:'',right:'',points:'1'}]);
 const [error,setError]=useState(''),[busy,setBusy]=useState(false),[uploads,setUploads]=useState<Record<string,boolean>>({}),[uncertain,setUncertain]=useState(false);
 const [pasteNotice,setPasteNotice]=useState('');
 const pending=useRef<{input:QuestionDraft;requestId:string}|null>(null),sending=useRef(false);
 const optionRefs=useRef<(HTMLInputElement|null)[]>([]),pendingFocusOption=useRef<number|null>(null);
 const mounted=useRef(true);
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;};},[]);
 useEffect(()=>{
  if(pendingFocusOption.current!==null){
   const idx=pendingFocusOption.current;pendingFocusOption.current=null;
   optionRefs.current[idx]?.focus();
  }
 },[options.length]);

 const uploading=Object.values(uploads).some(Boolean),locked=readOnly||busy||uncertain||uploading;
 const headingTitle=readOnly?'Xem câu hỏi':initial?'Sửa câu hỏi':'Thêm câu hỏi';

 function changed(){
  if(!dirty.current){dirty.current=true;onDirtyChange?.(true);}
  if(!uncertain)pending.current=null;
  setError('');
 }
 function uploadBusy(key:string,value:boolean){setUploads(previous=>previous[key]===value?previous:{...previous,[key]:value});}
 function removeOption(index:number){
  changed();
  setOptions(previous=>previous.filter((_,i)=>i!==index));
  setAnswer(previous=>previous.filter(i=>i!==index).map(i=>i>index?i-1:i));
  setRows(previous=>previous.map(row=>({...row,correctIndex:row.correctIndex===index?-1:row.correctIndex>index?row.correctIndex-1:row.correctIndex})));
 }
 function draft():QuestionDraft{
  if(qtype==='hot'){
   return{
    qtype:'hot',required,body:body.trim(),image,
    options:[],answer:hotRegion??[],rows:null,points:Number(points)
   };
  }
  if(qtype==='match'){
   const normalized=matchPairs.map(pair=>({left:pair.left.trim(),right:pair.right.trim(),points:Number(pair.points)}));
   return{
    qtype:'match',required,body:body.trim(),image,
    options:normalized.map(pair=>({text:pair.right,image:null})),
    rows:normalized.map(pair=>({text:pair.left,correct:pair.right,points:pair.points})),
    answer:[],
    points:normalized.reduce((sum,pair)=>sum+(Number.isFinite(pair.points)?pair.points:0),0)
   };
  }
  return{
   qtype,required,body:body.trim(),image,
   options:options.map(option=>({...option,text:option.text.trim()})),
   answer:qtype==='grid'?[]:[...answer].sort((a,b)=>a-b),
   rows:qtype==='grid'?rows.map(row=>({text:row.text.trim(),correct:options[row.correctIndex]?.text.trim()||'',points:Number(row.points)})):null,
   points:qtype==='grid'?rows.reduce((sum,row)=>sum+(Number.isFinite(Number(row.points))?Number(row.points):0),0):Number(points)
  };
 }
 function validate(input:QuestionDraft){
  if(!input.body)return 'Nhập nội dung câu hỏi.';
  if(input.qtype==='hot'){
   if(!input.image)return 'Câu bấm vào hình cần tải lên một ảnh hợp lệ.';
   if(!isValidHotRegion(input.answer))return 'Hãy kéo chuột trên ảnh để khoanh một vùng đáp án đúng hợp lệ.';
   if(!Number.isFinite(input.points)||input.points<=0)return 'Điểm câu hỏi phải lớn hơn 0.';
   return '';
  }
  if(input.qtype==='match'){
   const pairs=input.rows||[];
   if(pairs.length<2||pairs.length>8)return 'Câu ghép nối cần từ 2 đến 8 cặp ghép.';
   for(const [i,pair] of pairs.entries()){
    if(!pair.text||!pair.correct)return 'Nhập đầy đủ vế trái và vế phải cho cặp '+(i+1)+'.';
    if(!Number.isFinite(pair.points)||pair.points<=0)return 'Điểm cặp '+(i+1)+' phải lớn hơn 0.';
   }
   if(new Set(pairs.map(p=>p.text)).size!==pairs.length)return 'Nội dung các mục bên trái không được trùng nhau.';
   if(new Set(pairs.map(p=>p.correct)).size!==pairs.length)return 'Nội dung các mảnh ghép bên phải không được trùng nhau.';
   return '';
  }
  if(input.options.length<2||input.options.length>8||input.options.some(option=>!option.text))return 'Nhập đầy đủ từ 2 đến 8 lựa chọn.';
  if(new Set(input.options.map(option=>option.text)).size!==input.options.length)return 'Nội dung các lựa chọn không được trùng nhau.';
  if(input.qtype==='grid'){
   for(const [i,row]of(input.rows||[]).entries()){
    if(!row.text)return 'Nhập nội dung dòng '+(i+1)+'.';
    if(!row.correct||!Number.isFinite(row.points)||row.points<=0)return 'Bổ sung đáp án đúng và điểm hợp lệ cho dòng '+(i+1)+'.';
   }
   if(!input.rows?.length)return 'Thêm ít nhất một dòng.';
  }else{
   const key=Array.isArray(input.answer)?input.answer:[];
   if(input.qtype==='mc'&&key.length!==1||input.qtype==='cb'&&key.length<1)return 'Chọn đáp án đúng cho câu hỏi.';
   if(!Number.isFinite(input.points)||input.points<=0)return 'Điểm câu hỏi phải lớn hơn 0.';
  }
  return '';
 }
 async function save(){
  if(sending.current||readOnly||uploading)return;
  const input=pending.current?.input||draft(),message=validate(input);
  if(message){setError(message);return;}
  pending.current??={input,requestId:crypto.randomUUID()};
  sending.current=true;setBusy(true);setError('');
  try{
   await onSave(pending.current.input,pending.current.requestId);
   dirty.current=false;onDirtyChange?.(false);setUncertain(false);
  }catch(e){
   const value=e as Error;setError(value.message);
   setUncertain(!(e instanceof ApiError)||e.status===0||e.status>=500||e.status===429);
  }finally{sending.current=false;setBusy(false);}
 }
 async function close(){
  if(busy||uploading)return;
  if(!readOnly&&(uncertain||dirty.current)&&!await ask(uncertain?'Chưa xác nhận kết quả lưu. Đóng cửa sổ và tải lại danh sách để kiểm tra?':'Đóng và bỏ những thay đổi chưa lưu?'))return;
  dirty.current=false;onDirtyChange?.(false);
  onClose(uncertain);
 }
 async function handlePasteImage(event:ClipboardEvent<HTMLTextAreaElement>){
  if(locked||readOnly)return;
  const items=event.clipboardData?.items;if(!items)return;
  let imageFile:File|null=null;
  for(const item of Array.from(items)){
   if(item.kind==='file'&&['image/png','image/jpeg','image/webp','image/gif'].includes(item.type)){
    imageFile=item.getAsFile();break;
   }
  }
  if(!imageFile)return;
  event.preventDefault();
  if(imageFile.size>2*1024*1024){setError('Ảnh dán không được vượt quá 2 MB.');return;}
  setError('');setPasteNotice('Đang tải ảnh từ bộ nhớ tạm…');uploadBusy('paste-question',true);
  try{
   const form=new FormData();form.set('file',imageFile);
   const value=await apiFetch<{path:string}>('/api/teacher/images',{method:'POST',body:form});
   if(typeof value.path!=='string'||!value.path||/^https?:/.test(value.path))throw Error('Đường dẫn ảnh chưa hợp lệ.');
   if(mounted.current){changed();setImage(value.path);setPasteNotice('');}
  }catch(e){
   if(mounted.current){setPasteNotice('');setError((e as Error).message||'Chưa tải được ảnh dán.');}
  }finally{if(mounted.current)uploadBusy('paste-question',false);}
 }
 function handleOptionKeyDown(event:KeyboardEvent<HTMLInputElement>,index:number){
  if(event.key!=='Enter'||readOnly||locked)return;
  event.preventDefault();
  if(index<options.length-1){optionRefs.current[index+1]?.focus();return;}
  if(options.length<8){
   changed();
   pendingFocusOption.current=options.length;
   setOptions(previous=>[...previous,{text:'',image:null}]);
  }
 }
 const gridTotalPoints=rows.reduce((sum,row)=>{const n=Number(row.points);return sum+(Number.isFinite(n)&&n>0?n:0);},0);
 const matchTotalPoints=matchPairs.reduce((sum,pair)=>{const n=Number(pair.points);return sum+(Number.isFinite(n)&&n>0?n:0);},0);
 const formBody=<form className="question-form qf-form" onSubmit={event=>{event.preventDefault();void save();}}>
  <fieldset disabled={locked}>
   <div className="qf-editor-top">
    <div className="qf-question-input-wrap">
     {questionNumber!==undefined&&<span className="qf-question-badge">Câu {questionNumber}</span>}
     <label className="qf-sr-label"><span>Câu hỏi</span>
      <textarea aria-label="Câu hỏi" placeholder="Nhập nội dung câu hỏi… (Có thể dán ảnh trực tiếp bằng Ctrl+V)" rows={3} value={body} onPaste={event=>void handlePasteImage(event)} onChange={event=>{changed();setBody(event.target.value);}}/>
     </label>
    </div>
    <div className="qf-editor-side-controls">
     <ImageUpload compact label="Ảnh câu hỏi" path={image} disabled={locked} readOnly={readOnly} onBusyChange={value=>uploadBusy('question',value)} onChange={path=>{changed();setImage(path);}}/>
     <label className="qf-type-select"><span>Loại câu hỏi</span>
      <select aria-label="Loại câu hỏi" value={qtype} onChange={event=>{
       changed();
       const type=event.target.value as QuestionDraft['qtype'];
       if(qtype==='grid'&&type==='match'){
        if(rows.some(r=>r.text.trim()||r.correctIndex>=0)){
         const converted:MatchPair[]=rows.slice(0,8).map(row=>({
          left:row.text,
          right:row.correctIndex>=0?(options[row.correctIndex]?.text||''):'',
          points:row.points||'1'
         }));
         while(converted.length<2)converted.push({left:'',right:'',points:'1'});
         setMatchPairs(converted);
        }else if(options.some(o=>o.text.trim())){
         const converted:MatchPair[]=options.slice(0,8).map(opt=>({left:'',right:opt.text,points:'1'}));
         while(converted.length<2)converted.push({left:'',right:'',points:'1'});
         setMatchPairs(converted);
        }
       }else if(qtype==='match'&&type==='grid'){
        if(matchPairs.some(p=>p.left.trim()||p.right.trim())){
         const uniqueRights:string[]=[];
         for(const pair of matchPairs){
          const rightText=pair.right.trim();
          if(rightText&&!uniqueRights.includes(rightText))uniqueRights.push(rightText);
         }
         const nextOptions=uniqueRights.map(text=>({text,image:null as string|null}));
         while(nextOptions.length<2)nextOptions.push({text:'',image:null});
         setOptions(nextOptions.slice(0,8));
         setRows(matchPairs.map(pair=>({
          text:pair.left,
          correctIndex:nextOptions.slice(0,8).findIndex(o=>o.text.trim()!==''&&o.text.trim()===pair.right.trim()),
          points:pair.points||'1'
         })));
        }
       }
       setType(type);
       if(type==='mc')setAnswer(previous=>previous.slice(0,1));
      }}>
       <option value="mc">Một đáp án</option>
       <option value="cb">Nhiều đáp án</option>
       <option value="grid">Câu bảng</option>
       <option value="match">Ghép nối</option>
       <option value="hot">Bấm vào hình</option>
      </select>
     </label>
    </div>
   </div>
   {pasteNotice&&<p role="status" className="qf-image-status">{pasteNotice}</p>}

   {qtype==='hot'?<section className="qf-hot-section">
    {image?<RegionEditor image={image} value={hotRegion} disabled={locked} readOnly={readOnly} onChange={next=>{changed();setHotRegion(next);}}/>:<p className="qf-helper-text">Hãy bấm biểu tượng ảnh ở góc phải (hoặc dán ảnh bằng Ctrl+V) để tải ảnh cho câu bấm hình.</p>}
   </section>:qtype==='match'?<section className="qf-match-section">
    {!readOnly&&<p className="qf-helper-text">Nhập từng cặp ghép đúng (Vế trái cố định ↔ Mảnh ghép bên phải). Khi học sinh làm bài, các mảnh ghép bên phải sẽ tự động xáo trộn.</p>}
    <div className="qf-match-list">
     {matchPairs.map((pair,index)=><div className="qf-match-edit-row" key={index}>
      <span className="qf-grid-idx">{index+1}.</span>
      <input aria-label={'Vế trái cặp '+(index+1)} placeholder={'Vế trái '+(index+1)} value={pair.left} onChange={event=>{changed();setMatchPairs(prev=>prev.map((p,i)=>i===index?{...p,left:event.target.value}:p));}}/>
      <span className="qf-match-arrow" aria-hidden="true">↔</span>
      <input aria-label={'Vế phải cặp '+(index+1)} placeholder={'Mảnh ghép '+(index+1)} value={pair.right} onChange={event=>{changed();setMatchPairs(prev=>prev.map((p,i)=>i===index?{...p,right:event.target.value}:p));}}/>
      <input type="number" aria-label={'Điểm cặp '+(index+1)} min="0" step="any" value={pair.points} onChange={event=>{changed();setMatchPairs(prev=>prev.map((p,i)=>i===index?{...p,points:event.target.value}:p));}}/>
      {!readOnly&&<Button type="button" size="sm" variant="ghost" className="qf-icon-btn" aria-label={'Xóa cặp '+(index+1)} title={'Xóa cặp '+(index+1)} disabled={matchPairs.length<=2} onClick={()=>{changed();setMatchPairs(prev=>prev.filter((_,i)=>i!==index));}}><X size={16}/></Button>}
     </div>)}
    </div>
    {!readOnly&&<div style={{display:'flex',gap:'8px',flexWrap:'wrap'}}>
     <Button type="button" variant="outline" size="sm" className="qf-add-inline-btn" disabled={matchPairs.length>=8} onClick={()=>{changed();setMatchPairs(prev=>[...prev,{left:'',right:'',points:'1'}]);}}><Plus size={16}/>Thêm cặp ghép</Button>
     <Button type="button" variant="outline" size="sm" className="qf-add-inline-btn" onClick={()=>{changed();setMatchPairs(prev=>prev.map(p=>({...p,left:p.right,right:p.left})));}}><ArrowLeftRight size={15}/>Đảo vế trái ↔ phải</Button>
    </div>}
   </section>:qtype!=='grid'?<section className="qf-options-section">
    {!readOnly&&<p className="qf-helper-text">Bấm vào ô tròn/vuông bên trái để đánh dấu đáp án đúng. Nhấn Enter ở ô lựa chọn để thêm nhanh.</p>}
    <div className="qf-options-list">
     {options.map((option,index)=>{
      const isCorrect=answer.includes(index);
      return <div className={'qf-option-row'+(isCorrect?' is-correct':'')} key={index}>
       <input type={qtype==='mc'?'radio':'checkbox'} name="correct-answer" aria-label={'Đáp án đúng '+(index+1)} checked={isCorrect} onChange={()=>{changed();setAnswer(previous=>qtype==='mc'?[index]:previous.includes(index)?previous.filter(i=>i!==index):[...previous,index]);}}/>
       <div className="qf-option-input-wrap">
        <input ref={el=>{optionRefs.current[index]=el;}} aria-label={'Nội dung lựa chọn '+(index+1)} placeholder={'Lựa chọn '+(index+1)} value={option.text} onKeyDown={event=>handleOptionKeyDown(event,index)} onChange={event=>{changed();setOptions(previous=>previous.map((value,i)=>i===index?{...value,text:event.target.value}:value));}}/>
        {isCorrect&&<span className="qf-correct-tag"><Check size={14} aria-hidden="true"/>Đáp án đúng</span>}
       </div>
       <ImageUpload compact label={'Ảnh lựa chọn '+(index+1)} path={option.image} disabled={locked} readOnly={readOnly} onBusyChange={value=>uploadBusy('option-'+index,value)} onChange={path=>{changed();setOptions(previous=>previous.map((value,i)=>i===index?{...value,image:path}:value));}}/>
       {!readOnly&&<Button type="button" size="sm" variant="ghost" className="qf-icon-btn" aria-label={'Xóa lựa chọn '+(index+1)} title={'Xóa lựa chọn '+(index+1)} disabled={options.length<=2} onClick={()=>removeOption(index)}><X size={17}/></Button>}
      </div>;
     })}
    </div>
    {!readOnly&&<Button type="button" variant="outline" size="sm" className="qf-add-inline-btn" disabled={options.length>=8} onClick={()=>{changed();pendingFocusOption.current=options.length;setOptions(previous=>[...previous,{text:'',image:null}]);}}><Plus size={16}/>Thêm lựa chọn</Button>}
   </section>:<section className="qf-grid-section">
    <div className="qf-grid-columns">
     <div className="qf-grid-col-panel">
      <h3>Các dòng (Hàng)</h3>
      {rows.map((row,index)=><div className="qf-grid-list-item" key={index}>
       <span className="qf-grid-idx">{index+1}.</span>
       <input aria-label={'Nội dung dòng '+(index+1)} placeholder={'Dòng '+(index+1)} value={row.text} onChange={event=>{changed();setRows(previous=>previous.map((value,i)=>i===index?{...value,text:event.target.value}:value));}}/>
       {!readOnly&&<Button type="button" variant="ghost" size="sm" className="qf-icon-btn" aria-label={'Xóa dòng '+(index+1)} title={'Xóa dòng '+(index+1)} disabled={rows.length<=1} onClick={()=>{changed();setRows(previous=>previous.filter((_,i)=>i!==index));}}><X size={16}/></Button>}
      </div>)}
      {!readOnly&&<Button type="button" variant="outline" size="sm" className="qf-add-inline-btn" onClick={()=>{changed();setRows(previous=>[...previous,{text:'',correctIndex:-1,points:'1'}]);}}><Plus size={16}/>Thêm dòng</Button>}
     </div>
     <div className="qf-grid-col-panel">
      <h3>Các cột (Đáp án)</h3>
      {options.map((option,index)=><div className="qf-grid-list-item" key={index}>
       <span className="qf-grid-idx">{index+1}.</span>
       <input aria-label={'Nội dung lựa chọn '+(index+1)} placeholder={'Cột '+(index+1)} value={option.text} onChange={event=>{changed();setOptions(previous=>previous.map((value,i)=>i===index?{...value,text:event.target.value}:value));}}/>
       <ImageUpload compact label={'Ảnh lựa chọn '+(index+1)} path={option.image} disabled={locked} readOnly={readOnly} onBusyChange={value=>uploadBusy('option-'+index,value)} onChange={path=>{changed();setOptions(previous=>previous.map((value,i)=>i===index?{...value,image:path}:value));}}/>
       {!readOnly&&<Button type="button" size="sm" variant="ghost" className="qf-icon-btn" aria-label={'Xóa lựa chọn '+(index+1)} title={'Xóa cột '+(index+1)} disabled={options.length<=2} onClick={()=>removeOption(index)}><X size={16}/></Button>}
      </div>)}
      {!readOnly&&<Button type="button" variant="outline" size="sm" className="qf-add-inline-btn" disabled={options.length>=8} onClick={()=>{changed();setOptions(previous=>[...previous,{text:'',image:null}]);}}><Plus size={16}/>Thêm cột</Button>}
     </div>
    </div>
    <div className="qf-grid-matrix-wrap">
     <h3>Khóa đáp án và điểm từng dòng</h3>
     <table className="qf-grid-matrix">
      <thead><tr><th>Dòng</th>{options.map((option,j)=><th key={j}>{option.text.trim()||'Cột '+(j+1)}</th>)}<th className="qf-grid-points-col">Điểm</th></tr></thead>
      <tbody>{rows.map((row,i)=><tr key={i}>
       <td className="qf-grid-row-label">{row.text.trim()||'Dòng '+(i+1)}</td>
       {options.map((_,j)=><td key={j} className={row.correctIndex===j?'is-selected':undefined}>
        <input type="radio" name={'grid-row-correct-'+i} aria-label={'Đáp án đúng dòng '+(i+1)+' cột '+(j+1)} checked={row.correctIndex===j} onChange={()=>{changed();setRows(previous=>previous.map((value,idx)=>idx===i?{...value,correctIndex:j}:value));}}/>
       </td>)}
       <td className="qf-grid-points-col"><input type="number" aria-label={'Điểm dòng '+(i+1)} min="0" step="any" value={row.points} onChange={event=>{changed();setRows(previous=>previous.map((value,idx)=>idx===i?{...value,points:event.target.value}:value));}}/></td>
      </tr>)}</tbody>
     </table>
    </div>
   </section>}
  </fieldset>
  {error&&<p role="alert" className="form-error">{error}</p>}
  <footer className="qf-card-footer">
   <div className="qf-footer-points">
    {qtype==='grid'?<span className="qf-grid-total">Tổng điểm: <b>{gridTotalPoints}</b></span>:qtype==='match'?<span className="qf-grid-total">Tổng điểm: <b>{matchTotalPoints}</b></span>:<label className="qf-points-field">Điểm câu hỏi<input type="number" aria-label="Điểm câu hỏi" min="0" step="any" disabled={locked} value={points} onChange={event=>{changed();setPoints(event.target.value);}}/></label>}
   </div>
   <div className="qf-footer-right">
    <label className="qf-switch">
     <input type="checkbox" checked={required} disabled={locked} onChange={event=>{changed();setRequired(event.target.checked);}}/>
     <span className="qf-switch-pill" aria-hidden="true"/>
     <span>Bắt buộc</span>
    </label>
    <Button type="button" variant="outline" disabled={busy||uploading} onClick={()=>void close()}>{readOnly?'Đóng':'Hủy'}</Button>
    {!readOnly&&<Button type="submit" disabled={busy||uploading}>{busy?'Đang lưu…':uncertain?'Thử lưu lại':'Lưu câu hỏi'}</Button>}
   </div>
  </footer>
 </form>;

 if(inline)return <article className="qf-card qf-card-active" role="region" aria-label={headingTitle}><div className="qf-active-bar" aria-hidden="true"/>{formBody}{confirmation}</article>;
 return <EditorDialog title={headingTitle} wide busy={busy||uploading} onClose={()=>void close()}>{formBody}{confirmation}</EditorDialog>;
}
