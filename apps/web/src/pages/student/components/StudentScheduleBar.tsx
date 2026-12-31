import {useEffect,useState} from 'react';

export interface StudentScheduleBarProps{
 attemptId:string;
 startedAt?:number;
 studentName?:string;
 className?:string;
 paused?:boolean;
}

const pad2=(n:number)=>String(Math.max(0,Math.floor(n))).padStart(2,'0');

function formatElapsed(totalSeconds:number):string{
 const clamped=Math.max(0,Math.floor(totalSeconds));
 const h=Math.floor(clamped/3600);
 const m=Math.floor((clamped%3600)/60);
 const s=clamped%60;
 return h>0?`${pad2(h)}:${pad2(m)}:${pad2(s)}`:`${pad2(m)}:${pad2(s)}`;
}

export default function StudentScheduleBar({attemptId,startedAt,studentName,className,paused=false}:StudentScheduleBarProps){
 const [nowMs,setNowMs]=useState(()=>Date.now());
 const [fallbackStart,setFallbackStart]=useState<{attemptId:string;ms:number}>(()=>({attemptId,ms:Date.now()}));
 const [frozen,setFrozen]=useState<{attemptId:string;seconds:number}|null>(null);

 useEffect(()=>{
  const now=Date.now();
  setNowMs(now);
  setFallbackStart(prev=>prev.attemptId===attemptId?prev:{attemptId,ms:now});
  setFrozen(null);
 },[attemptId]);

 useEffect(()=>{
  if(paused)return;
  const timer=window.setInterval(()=>setNowMs(Date.now()),1000);
  return()=>window.clearInterval(timer);
 },[paused]);

 const baseStart=typeof startedAt==='number'&&Number.isFinite(startedAt)
  ?startedAt
  :(fallbackStart.attemptId===attemptId?fallbackStart.ms:nowMs);
 const liveElapsed=Math.max(0,Math.floor((nowMs-baseStart)/1000));

 useEffect(()=>{
  if(paused){
   setFrozen(prev=>prev&&prev.attemptId===attemptId?prev:{attemptId,seconds:liveElapsed});
  }else{
   setFrozen(null);
  }
 },[paused,attemptId,liveElapsed]);

 const elapsedSeconds=paused&&frozen&&frozen.attemptId===attemptId?frozen.seconds:liveElapsed;
 const trimmedName=studentName?.trim()||'';
 const trimmedClass=className?.trim()||'';
 const formattedClass=trimmedClass?(/^lớp\b/i.test(trimmedClass)?trimmedClass:`Lớp ${trimmedClass}`):'';

 return (
  <div role="region" aria-label="Thời gian làm bài" className="student-schedule-bar">
   {(trimmedName||formattedClass)&&(
    <div className="student-schedule-seg is-student-seg">
     {trimmedName&&<strong className="student-schedule-name">{trimmedName}</strong>}
     {formattedClass&&<span className="student-schedule-class">{formattedClass}</span>}
    </div>
   )}
   <div className="student-schedule-seg is-elapsed-seg">
    <span className="student-schedule-label">THỜI GIAN LÀM BÀI</span>
    <strong className="student-schedule-value is-elapsed">{formatElapsed(elapsedSeconds)}</strong>
   </div>
  </div>
 );
}
