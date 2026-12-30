import {useEffect,useMemo,useState} from 'react';
import {apiFetch} from './api';
import {useTeacherCache} from './teacherCache';
import {autoClassFor,autoClassForSchools,type TimetableVersion} from '../../../../packages/shared/src/timetable';
import type {TeacherClass} from '../../../../packages/shared/src/teacherCatalog';

interface TimetableResponse{versions:TimetableVersion[]}
interface PeriodTimesResponse{times:string[];bySchool?:Record<string,string[]>}
interface ScheduleSnapshot{versions:TimetableVersion[];times:string[];bySchool?:Record<string,string[]>}

const SCHEDULE_CACHE_KEY='autoClass:schedule';
const SCHEDULE_TTL_MS=10*60_000;

export function useAutoClass(onError?:(message:string|null)=>void,classes?:readonly TeacherClass[]):string|null{
 const cache=useTeacherCache();
 const [schedule,setSchedule]=useState<ScheduleSnapshot|null>(()=>cache?.get<ScheduleSnapshot>(SCHEDULE_CACHE_KEY)?.data??null);
 const [tick,setTick]=useState(0);

 useEffect(()=>{
  let active=true;
  const loadSchedule=async():Promise<ScheduleSnapshot>=>{
   const [timetable,periods]=await Promise.all([
    apiFetch<TimetableResponse>('/api/teacher/timetable'),
    apiFetch<PeriodTimesResponse>('/api/teacher/period-times')
   ]);
   return {
    versions:Array.isArray(timetable?.versions)?timetable.versions:[],
    times:Array.isArray(periods?.times)?periods.times:[],
    bySchool:periods?.bySchool
   };
  };
  const promise=cache
   ?cache.fetch<ScheduleSnapshot>(SCHEDULE_CACHE_KEY,loadSchedule,{ttlMs:SCHEDULE_TTL_MS})
   :loadSchedule();
  void promise.then(data=>{
   if(!active)return;
   setSchedule(data);
   onError?.(null);
  }).catch(error=>{
   if(!active)return;
   setSchedule(null);
   onError?.(error instanceof Error?error.message:'Chưa tải được thời khóa biểu để chọn lớp.');
  });
  return()=>{active=false;};
 },[cache,onError]);

 useEffect(()=>{
  const timer=window.setInterval(()=>setTick(value=>value+1),60_000);
  return()=>window.clearInterval(timer);
 },[]);

 return useMemo(()=>{
  if(!schedule||!schedule.versions.length||!schedule.times.length)return null;
  const now=new Date();
  if(classes?.length&&schedule.bySchool){
   const matched=autoClassForSchools(schedule.versions,schedule.times,schedule.bySchool,classes,now);
   return matched?matched.name:autoClassFor(schedule.versions,schedule.times,now);
  }
  return autoClassFor(schedule.versions,schedule.times,now);
 },[schedule,classes,tick]);
}
