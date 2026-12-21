import {useEffect,useState} from 'react';
import type {StudyClient} from '../../lib/studyClient';

export default function PrivateQuizImage({client,versionId,path,alt,className}:{client:StudyClient;versionId:string;path:string;alt:string;className:string}){
 const [src,setSrc]=useState(''),[error,setError]=useState('');
 useEffect(()=>{
  let active=true;setSrc('');setError('');
  void client.loadImage(path,versionId).then(value=>{if(active)setSrc(value);}).catch(value=>{if(active)setError(value instanceof Error?value.message:'Chưa tải được ảnh an toàn.');});
  return()=>{active=false;};
 },[client,path,versionId]);
 if(error)return <span role="alert" className="study-media-error">{error}</span>;
 if(!src)return <span role="status" className="study-media-loading">Đang mở ảnh…</span>;
 return <img className={className}src={src}alt={alt}referrerPolicy="no-referrer"/>;
}
