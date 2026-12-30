import {useLiveSchedule} from '../lib/useAutoClass';
import type {TeacherClass} from '../../../../packages/shared/src/teacherCatalog';

export function LiveScheduleBar({
 classes,
 showSchool=false,
 enabled=true
}:{
 classes?:readonly TeacherClass[];
 showSchool?:boolean;
 enabled?:boolean;
}){
 const live=useLiveSchedule(classes,{enabled});
 const urgent=live.status==='current'&&live.remainingSeconds<=300;
 const block=live.block;

 return (
  <div
   role="region"
   aria-label="Theo dõi thời gian và lớp học"
   className={`live-schedule-bar is-${live.status}${urgent?' is-urgent':''}`}
  >
   {live.status==='idle'||!block?(
    <div className="live-schedule-seg">
     <span className="live-schedule-label">TRẠNG THÁI</span>
     <strong className="live-schedule-value is-class">Ngoài giờ học</strong>
    </div>
   ):(
    <>
     <div className="live-schedule-seg" title={block.schoolLabel?`${block.className} — ${block.schoolLabel}`:block.className}>
      <span className="live-schedule-label">{live.status==='current'?'LỚP ĐANG HỌC':'LỚP SẮP HỌC'}</span>
      <strong className="live-schedule-value is-class">
       <span>{block.className}</span>
       {showSchool&&block.schoolLabel&&<em className="live-schedule-school">{block.schoolLabel}</em>}
      </strong>
     </div>
     <div className="live-schedule-seg">
      <span className="live-schedule-label">{block.periodLabel}</span>
      <strong className="live-schedule-value">{block.timeRangeLabel}</strong>
     </div>
     <div className="live-schedule-seg">
      <span className="live-schedule-label">{live.status==='current'?'CÒN LẠI':'BẮT ĐẦU SAU'}</span>
      <strong className="live-schedule-value is-countdown">{live.countdownLabel}</strong>
     </div>
    </>
   )}
   <div className="live-schedule-seg live-schedule-clock-seg">
    <span className="live-schedule-label">HIỆN TẠI</span>
    <strong className="live-schedule-value is-clock">{live.clockLabel}</strong>
   </div>
  </div>
 );
}
