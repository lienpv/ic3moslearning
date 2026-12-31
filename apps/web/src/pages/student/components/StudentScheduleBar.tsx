import {useEffect,useMemo,useState} from 'react';
import type {StudentSchedule} from '../../../../../../packages/shared/src/tasks';
import {liveStudentScheduleStatus} from '../../../../../../packages/shared/src/timetable';

export default function StudentScheduleBar({schedule}:{schedule?:StudentSchedule}){
 const [nowMs,setNowMs]=useState(()=>Date.now());

 useEffect(()=>{
  const timer=window.setInterval(()=>setNowMs(Date.now()),1000);
  return()=>window.clearInterval(timer);
 },[]);

 const live=useMemo(()=>liveStudentScheduleStatus(schedule,new Date(nowMs)),[schedule,nowMs]);
 const urgent=live.status==='current'&&live.remainingSeconds<=300;
 const block=live.block;

 return (
  <div
   role="region"
   aria-label="Thời gian học hiện tại"
   className={`student-schedule-bar is-${live.status}${urgent?' is-urgent':''}`}
  >
   {live.status==='idle'||!block?(
    <div className="student-schedule-seg">
     <span className="student-schedule-label">TRẠNG THÁI</span>
     <strong className="student-schedule-value is-status">Ngoài giờ</strong>
    </div>
   ):(
    <>
     <div className="student-schedule-seg">
      <span className="student-schedule-label">{live.status==='current'?'LỚP':'SẮP HỌC'}</span>
      <strong className="student-schedule-value is-class">{block.className}</strong>
     </div>
     <div className="student-schedule-seg">
      <span className="student-schedule-label">{live.status==='current'?'CÒN LẠI':'VÀO TIẾT SAU'}</span>
      <strong className="student-schedule-value is-countdown">{live.countdownLabel}</strong>
     </div>
    </>
   )}
   <div className="student-schedule-seg is-clock-seg">
    <span className="student-schedule-label">HIỆN TẠI</span>
    <strong className="student-schedule-value is-clock">{live.clockLabel}</strong>
   </div>
  </div>
 );
}
