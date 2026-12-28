import {useEffect,useRef,useState} from 'react';
import {ImagePlus,X} from 'lucide-react';
import {apiFetch} from '../../../lib/api';
import {Button} from '../../../components/ui/button';

interface Props{
 label:string;
 path:string|null;
 onChange:(path:string|null)=>void;
 disabled?:boolean;
 readOnly?:boolean;
 compact?:boolean;
 onBusyChange?:(busy:boolean)=>void;
}

export default function ImageUpload({label,path,onChange,disabled,readOnly,compact=false,onBusyChange}:Props){
 const [url,setUrl]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false),[revision,setRevision]=useState(0),mounted=useRef(true),upload=useRef<AbortController|null>(null),notify=useRef(onBusyChange);notify.current=onBusyChange;
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;upload.current?.abort();notify.current?.(false);};},[]);
 useEffect(()=>{
  let active=true;const controller=new AbortController();setUrl('');setError('');
  if(path)void apiFetch<{url:string}>('/api/teacher/images?path='+encodeURIComponent(path),{signal:controller.signal}).then(value=>{
   const target=new URL(value.url,location.origin);
   if(!['https:','http:'].includes(target.protocol)||target.username||target.password)throw Error('Ảnh xem trước chưa hợp lệ.');
   if(active)setUrl(target.href);
  }).catch(e=>{if(active)setError(e.message);});
  return()=>{active=false;controller.abort();};
 },[path,revision]);
 async function choose(file?:File){
  if(!file||busy||disabled||readOnly)return;setError('');
  if(file.size>2*1024*1024){setError('Ảnh không được vượt quá 2 MB.');return;}
  if(!['image/png','image/jpeg','image/webp','image/gif'].includes(file.type)){setError('Chọn ảnh PNG, JPEG, WebP hoặc GIF.');return;}
  const controller=new AbortController();upload.current=controller;setBusy(true);notify.current?.(true);
  try{
   const body=new FormData();body.set('file',file);
   const value=await apiFetch<{path:string}>('/api/teacher/images',{method:'POST',body,signal:controller.signal});
   if(typeof value.path!=='string'||!value.path||/^https?:/.test(value.path))throw Error('Đường dẫn ảnh chưa hợp lệ.');
   if(mounted.current)onChange(value.path);
  }catch(e){if(mounted.current)setError((e as Error).message);}
  finally{if(mounted.current){setBusy(false);notify.current?.(false);}upload.current=null;}
 }
 return <div className={'question-image-field'+(compact?' is-compact':'')}>
  {!readOnly&&<label className={'qf-image-trigger'+(compact?' compact':'')+(disabled||busy?' is-disabled':'')} title={label}>
   <ImagePlus size={compact?18:17} aria-hidden="true"/>
   {!compact&&<span>{path?'Đổi ảnh':'Chèn ảnh'}</span>}
   <input type="file" className="sr-only" accept="image/png,image/jpeg,image/webp,image/gif" aria-label={label} disabled={disabled||busy} onChange={event=>{const file=event.target.files?.[0];event.target.value='';void choose(file);}}/>
  </label>}
  {busy&&<p role="status" className="qf-image-status">Đang tải ảnh…</p>}
  {(url||(path&&!readOnly))&&<div className="qf-image-preview-wrap">
   {url&&<img src={url} alt={label} referrerPolicy="no-referrer" onError={()=>{setUrl('');setError('Chưa mở được ảnh.');}}/>}
   {path&&!readOnly&&<Button type="button" variant="ghost" size="sm" className="qf-image-remove" disabled={disabled||busy} onClick={()=>onChange(null)}><X size={14}/>Bỏ {label.toLocaleLowerCase('vi')}</Button>}
  </div>}
  {error&&<div className="qf-image-error"><p role="alert" className="form-error">{error}</p>{path&&<Button type="button" variant="outline" size="sm" onClick={()=>setRevision(value=>value+1)}>Tải lại ảnh</Button>}</div>}
 </div>;
}
