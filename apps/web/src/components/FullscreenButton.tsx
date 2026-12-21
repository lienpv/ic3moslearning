import {useEffect,useState} from 'react';
import {Maximize,Minimize} from 'lucide-react';

function isFullscreenSupported(){
 return typeof document!=='undefined'
  &&typeof document.documentElement.requestFullscreen==='function'
  &&typeof document.exitFullscreen==='function'
  &&document.fullscreenEnabled!==false;
}

export default function FullscreenButton(){
 const supported=isFullscreenSupported();
 const [fullscreen,setFullscreen]=useState(()=>supported&&!!document.fullscreenElement),[error,setError]=useState('');
 useEffect(()=>{
  if(!supported)return;
  const sync=()=>{setFullscreen(!!document.fullscreenElement);setError('');};
  document.addEventListener('fullscreenchange',sync);
  return()=>document.removeEventListener('fullscreenchange',sync);
 },[supported]);
 if(!supported)return null;
 async function toggle(){
  setError('');
  try{
   if(document.fullscreenElement)await document.exitFullscreen();
   else await document.documentElement.requestFullscreen();
  }catch{
   setError('Không thể đổi chế độ toàn màn hình.');
  }
 }
 return <div className="student-fullscreen-control">
  {error&&<span role="alert">{error}</span>}
  <button type="button" onClick={()=>void toggle()} aria-label={fullscreen?'Thoát toàn màn hình':'Toàn màn hình'}>
   {fullscreen?<Minimize size={15}/>:<Maximize size={15}/>}
   {fullscreen?'Thoát toàn màn hình':'Toàn màn hình'}
  </button>
 </div>;
}
