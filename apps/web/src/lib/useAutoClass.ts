import {useEffect,useMemo,useState} from 'react';
import {apiFetch} from './api';
import {useTeacherCache} from './teacherCache';
import {autoClassFor,liveScheduleStatus,suggestClassForSchedule,type AutoClassSuggestion,type LiveScheduleStatus,type TimetableVersion} from '../../../../packages/shared/src/timetable';
import {buildSchoolTree,type SchoolRecord,type TeacherClass} from '../../../../packages/shared/src/teacherCatalog';

interface TimetableResponse{versions:TimetableVersion[]}
interface PeriodTimesResponse{times:string[];bySchool?:Record<string,string[]>}
interface ScheduleSnapshot{versions:TimetableVersion[];times:string[];bySchool?:Record<string,string[]>}

export interface SchoolFilterOption{id:string;name:string;isBranch:boolean}

const SCHEDULE_CACHE_KEY='autoClass:schedule';
const SCHEDULE_TTL_MS=10*60_000;

export function deriveSchoolFilterOptions(schools:readonly SchoolRecord[]|undefined,classes:readonly TeacherClass[]):SchoolFilterOption[]{
 if(schools?.length){
  return buildSchoolTree(schools).map(s=>({id:s.id,name:s.name,isBranch:s.isBranch}));
 }
 const map=new Map<string,SchoolFilterOption>();
 for(const cls of classes){
  if(!cls.schoolId||map.has(cls.schoolId))continue;
  map.set(cls.schoolId,{id:cls.schoolId,name:cls.schoolLabel||cls.schoolName||cls.schoolId,isBranch:false});
 }
 return Array.from(map.values());
}

export function formatSuggestionHint(s:AutoClassSuggestion):string{
 const schoolPart=s.schoolLabel?` · ${s.schoolLabel}`:'';
 return s.status==='current'
  ?`Đang học tiết ${s.slot} (${s.periodRange})${schoolPart}`
  :`Sắp học tiết ${s.slot} (còn ${s.minutesUntilStart} phút, ${s.periodRange})${schoolPart}`;
}

function useScheduleSnapshot(onError?:(message:string|null)=>void,enabled=true):{schedule:ScheduleSnapshot|null;tick:number}{
 const cache=useTeacherCache();
 const [schedule,setSchedule]=useState<ScheduleSnapshot|null>(()=>cache?.get<ScheduleSnapshot>(SCHEDULE_CACHE_KEY)?.data??null);
 const [tick,setTick]=useState(0);

 useEffect(()=>{
  if(!enabled){
   const cached=cache?.get<ScheduleSnapshot>(SCHEDULE_CACHE_KEY)?.data??null;
   if(cached)setSchedule(cached);
   return;
  }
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
 },[cache,enabled,onError]);

 useEffect(()=>{
  const timer=window.setInterval(()=>setTick(value=>value+1),60_000);
  return()=>window.clearInterval(timer);
 },[]);

 return {schedule,tick};
}

export function useAutoSuggestion(
 classes?:readonly TeacherClass[],
 onError?:(message:string|null)=>void,
 options?:{upcomingWindowMinutes?:number;enabled?:boolean}
):AutoClassSuggestion<TeacherClass>|null{
 const enabled=options?.enabled??true;
 const upcomingWindowMinutes=options?.upcomingWindowMinutes??45;
 const {schedule,tick}=useScheduleSnapshot(onError,enabled);

 return useMemo(()=>{
  if(!schedule||!classes?.length)return null;
  return suggestClassForSchedule(schedule.versions,schedule.times,schedule.bySchool,classes,new Date(),{upcomingWindowMinutes});
 },[schedule,classes,upcomingWindowMinutes,tick]);
}

export function useLiveSchedule(
 classes?:readonly TeacherClass[],
 options?:{upcomingWindowMinutes?:number;enabled?:boolean}
):LiveScheduleStatus{
 const enabled=options?.enabled??true;
 const upcomingWindowMinutes=options?.upcomingWindowMinutes??45;
 const {schedule}=useScheduleSnapshot(undefined,enabled);
 const [nowMs,setNowMs]=useState(()=>Date.now());

 useEffect(()=>{
  const timer=window.setInterval(()=>setNowMs(Date.now()),1000);
  return()=>window.clearInterval(timer);
 },[]);

 return useMemo(()=>liveScheduleStatus(
  schedule?.versions??[],
  schedule?.times??[],
  schedule?.bySchool,
  classes??[],
  new Date(nowMs),
  {upcomingWindowMinutes}
 ),[schedule,classes,nowMs,upcomingWindowMinutes]);
}

export function useAutoClass(onError?:(message:string|null)=>void,classes?:readonly TeacherClass[]):string|null{
 const {schedule,tick}=useScheduleSnapshot(onError,true);

 return useMemo(()=>{
  if(!schedule||!schedule.versions.length)return null;
  const now=new Date();
  if(classes?.length){
   const suggested=suggestClassForSchedule(schedule.versions,schedule.times,schedule.bySchool,classes,now,{upcomingWindowMinutes:0});
   return suggested?suggested.className:autoClassFor(schedule.versions,schedule.times,now);
  }
  return schedule.times.length?autoClassFor(schedule.versions,schedule.times,now):null;
 },[schedule,classes,tick]);
}
