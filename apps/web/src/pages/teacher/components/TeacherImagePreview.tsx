import {useEffect,useState} from 'react';
import {apiFetch} from '../../../lib/api';

const urlCache=new Map<string,string>();

export default function TeacherImagePreview({path,alt,className}:{path:string;alt:string;className?:string}){
 const [url,setUrl]=useState(()=>urlCache.get(path)||'');
 const [failed,setFailed]=useState(false);

 useEffect(()=>{
  let active=true;
  setFailed(false);
  const cached=urlCache.get(path);
  if(cached){setUrl(cached);return;}
  setUrl('');
  const controller=new AbortController();
  void apiFetch<{url:string}>('/api/teacher/images?path='+encodeURIComponent(path),{signal:controller.signal})
   .then(value=>{
    const target=new URL(value.url,location.origin);
    if(!['https:','http:'].includes(target.protocol)||target.username||target.password)throw Error('Ảnh xem trước chưa hợp lệ.');
    urlCache.set(path,target.href);
    if(active)setUrl(target.href);
   })
   .catch(()=>{if(active)setFailed(true);});
  return()=>{active=false;controller.abort();};
 },[path]);

 if(failed)return <span className="qf-image-fallback">Chưa mở được ảnh</span>;
 if(!url)return null;
 return <img src={url} alt={alt} className={className} referrerPolicy="no-referrer" onError={()=>{urlCache.delete(path);setUrl('');setFailed(true);}}/>;
}
