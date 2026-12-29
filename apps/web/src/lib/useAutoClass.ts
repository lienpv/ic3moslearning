import {useEffect,useState} from 'react';
import {apiFetch} from './api';
import {autoClassFor,autoClassForSchools,type TimetableVersion} from '../../../../packages/shared/src/timetable';
import type {TeacherClass} from '../../../../packages/shared/src/teacherCatalog';

interface TimetableResponse{versions:TimetableVersion[]}
interface PeriodTimesResponse{times:string[];bySchool?:Record<string,string[]>}

export function useAutoClass(onError?:(message:string|null)=>void,classes?:readonly TeacherClass[]):string|null{
 const [autoClass,setAutoClass]=useState<string|null>(null),[revision,setRevision]=useState(0);
 useEffect(()=>{
  let active=true;
  const update=async()=>{
   try{
    const [timetable,periods]=await Promise.all([
     apiFetch<TimetableResponse>('/api/teacher/timetable'),
     apiFetch<PeriodTimesResponse>('/api/teacher/period-times')
    ]);
    if(active){
     if(Array.isArray(timetable?.versions)&&Array.isArray(periods?.times)){
      const now=new Date();
      if(classes?.length&&periods.bySchool){
       const matched=autoClassForSchools(timetable.versions,periods.times,periods.bySchool,classes,now);
       setAutoClass(matched?matched.name:autoClassFor(timetable.versions,periods.times,now));
      }else{
       setAutoClass(autoClassFor(timetable.versions,periods.times,now));
      }
     }else{
      setAutoClass(null);
     }
     onError?.(null);
    }
   }catch(error){
    if(active){setAutoClass(null);onError?.(error instanceof Error?error.message:'Chưa tải được thời khóa biểu để chọn lớp.');}
   }
  };
  void update();
  const timer=window.setInterval(()=>setRevision(value=>value+1),60_000);
  return()=>{active=false;window.clearInterval(timer);};
 },[revision,onError,classes]);
 return autoClass;
}
