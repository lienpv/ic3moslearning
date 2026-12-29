import {useEffect,useState} from 'react';
import {apiFetch} from './api';
import {autoClassFor,type TimetableVersion} from '../../../../packages/shared/src/timetable';

interface TimetableResponse{versions:TimetableVersion[]}
interface PeriodTimesResponse{times:string[]}

export function useAutoClass(onError?:(message:string|null)=>void):string|null{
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
      setAutoClass(autoClassFor(timetable.versions,periods.times,new Date()));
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
 },[revision,onError]);
 return autoClass;
}
