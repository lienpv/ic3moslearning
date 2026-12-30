import {SLOTS,SlotCode} from './roster.ts';

export interface TimetableVersion{name:string;from:string;cells:Record<'1'|'2'|'3'|'4'|'5',string[]>}
export interface ScheduleClassCandidate{id:string;name:string;schoolId?:string;parentSchoolId?:string|null;schoolName?:string;schoolLabel?:string}
export interface AutoClassSuggestion<T extends ScheduleClassCandidate=ScheduleClassCandidate>{
 cls:T;
 classId:string;
 className:string;
 schoolId:string;
 schoolLabel:string;
 slot:SlotCode;
 periodRange:string;
 status:'current'|'upcoming';
 minutesUntilStart:number;
}
export function versionFor(versions:readonly TimetableVersion[],day:string):TimetableVersion|null{
 return [...versions].filter(version=>version.from<=day).sort((a,b)=>b.from.localeCompare(a.from))[0]||null;
}
export function daySessions(version:TimetableVersion,day:string):{cls:string;slot:SlotCode;periods:1|2}[]{
 const weekday=new Date(day+'T00:00:00Z').getUTCDay();
 if(weekday<1||weekday>5)return [];
 const key=String(weekday) as '1'|'2'|'3'|'4'|'5';
 const cells=version.cells[key]||[];
 const result:{cls:string;slot:SlotCode;periods:1|2}[]=[];
 for(let index=0;index<SLOTS.length;index++){
  const cls=cells[index]||'',slot=SLOTS[index];
  if(!cls)continue;
  const prev=result.at(-1);
  if(prev&&prev.periods===1&&prev.cls===cls&&SLOTS.indexOf(prev.slot)+prev.periods===index&&slot.startsWith(prev.slot.startsWith('S')?'S':'C')){
   prev.periods=2;continue;
  }
  result.push({cls,slot,periods:1});
 }
 return result;
}
export function autoClassFor(versions:readonly TimetableVersion[],times:readonly string[],now:Date):string|null{
 const schoolNow=new Date(now.getTime()+7*60*60*1000),day=schoolNow.toISOString().slice(0,10);
 const version=versionFor(versions,day);
 if(!version)return null;
 const weekday=new Date(day+'T00:00:00Z').getUTCDay();
 if(weekday<1||weekday>5)return null;
 const minutes=schoolNow.getUTCHours()*60+schoolNow.getUTCMinutes();
 const index=times.findIndex(time=>{
  const range=parsePeriodRange(time);
  return !!range&&minutes>=range.start&&minutes<range.end;
 });
 if(index<0||index>=SLOTS.length)return null;
 return version.cells[String(weekday) as '1'|'2'|'3'|'4'|'5'][index]||null;
}

export function parsePeriodRange(value:string):{start:number;end:number}|null{
 const m=/^\s*(\d{1,2})[h:](\d{2})\s*[-–—]\s*(\d{1,2})[h:](\d{2})\s*$/.exec(value);if(!m)return null;
 const [h1,m1,h2,m2]=m.slice(1).map(Number);if(h1>23||h2>23||m1>59||m2>59)return null;
 const start=h1*60+m1,end=h2*60+m2;return start<end?{start,end}:null;
}

function hasConfiguredTimes(times?:readonly string[]):boolean{
 return !!times&&times.some(value=>parsePeriodRange(value)!==null);
}

export function matchClassesByName<T extends{name:string;schoolId?:string;schoolLabel?:string;schoolName?:string}>(classes:readonly T[],className:string|null|undefined,schoolId?:string):T[]{
 if(!className)return [];
 const norm=(s:string)=>s.normalize('NFC').trim().replace(/\s+/g,' ').toLocaleLowerCase('vi');
 const stripPrefix=(s:string)=>s.replace(/^(?:lớp|lop)\s+/u,'').trim();
 const stripNote=(s:string)=>s.replace(/\s*\([^)]*\)\s*$/u,'').trim();
 const key=norm(className);
 if(!key)return [];
 const stripped=stripPrefix(key);
 const bare=stripNote(stripped);
 const matches=classes.filter(c=>{
  const nameKey=norm(c.name);
  if(nameKey===key||nameKey===stripped||nameKey===bare)return true;
  const labels=Array.from(new Set([c.schoolLabel,c.schoolName].filter((v):v is string=>!!v&&!!v.trim())));
  for(const label of labels){
   for(const candidate of [
    norm(`${c.name} — ${label}`),
    norm(`${c.name} - ${label}`),
    norm(`${c.name} – ${label}`),
    norm(`${c.name} (${label})`)
   ]){
    if(candidate===key||candidate===stripped)return true;
   }
  }
  return false;
 });
 if(schoolId){
  const inSchool=matches.filter(c=>c.schoolId===schoolId);
  if(inSchool.length)return inSchool;
 }
 return matches;
}

export function matchClassByName<T extends{name:string;schoolLabel?:string;schoolName?:string}>(classes:readonly T[],className:string|null|undefined):T|undefined{
 return matchClassesByName(classes,className)[0];
}

export function suggestClassForSchedule<T extends ScheduleClassCandidate>(
 versions:readonly TimetableVersion[],
 defaultTimes:readonly string[],
 bySchool:Record<string,readonly string[]>|undefined,
 classes:readonly T[],
 now:Date,
 options?:{upcomingWindowMinutes?:number}
):AutoClassSuggestion<T>|null{
 if(!versions.length||!classes.length)return null;
 const schoolNow=new Date(now.getTime()+7*60*60*1000),day=schoolNow.toISOString().slice(0,10);
 const version=versionFor(versions,day);
 if(!version)return null;
 const weekday=new Date(day+'T00:00:00Z').getUTCDay();
 if(weekday<1||weekday>5)return null;
 const minutes=schoolNow.getUTCHours()*60+schoolNow.getUTCMinutes();
 const cells=version.cells[String(weekday) as '1'|'2'|'3'|'4'|'5']||[];
 const upcomingWindow=options?.upcomingWindowMinutes??45;
 const fallbackConfiguredTimes=hasConfiguredTimes(defaultTimes)
  ?defaultTimes
  :(bySchool?Object.values(bySchool).find(hasConfiguredTimes):undefined)??defaultTimes;
 let bestUpcoming:AutoClassSuggestion<T>|null=null;

 for(let index=0;index<SLOTS.length;index++){
  const cell=cells[index]||'';
  if(!cell)continue;
  const candidates=matchClassesByName(classes,cell);
  for(const cls of candidates){
   const ownTimes=cls.schoolId&&hasConfiguredTimes(bySchool?.[cls.schoolId])?bySchool![cls.schoolId]:undefined;
   const parentTimes=!ownTimes&&cls.parentSchoolId&&hasConfiguredTimes(bySchool?.[cls.parentSchoolId])?bySchool![cls.parentSchoolId]:undefined;
   const schoolTimes=ownTimes??parentTimes??fallbackConfiguredTimes;
   const candidateRaw=schoolTimes?.[index]||'';
   const rawTime=parsePeriodRange(candidateRaw)!==null?candidateRaw:(!ownTimes?(defaultTimes?.[index]||''):'');
   const range=parsePeriodRange(rawTime);
   if(!range)continue;
   if(minutes>=range.start&&minutes<range.end){
    return {
     cls,
     classId:cls.id,
     className:cls.name,
     schoolId:cls.schoolId||'',
     schoolLabel:cls.schoolLabel||cls.schoolName||'',
     slot:SLOTS[index],
     periodRange:rawTime.trim(),
     status:'current',
     minutesUntilStart:0
    };
   }
   if(upcomingWindow>0&&range.start>minutes){
    const diff=range.start-minutes;
    if(diff<=upcomingWindow&&(!bestUpcoming||diff<bestUpcoming.minutesUntilStart)){
     bestUpcoming={
      cls,
      classId:cls.id,
      className:cls.name,
      schoolId:cls.schoolId||'',
      schoolLabel:cls.schoolLabel||cls.schoolName||'',
      slot:SLOTS[index],
      periodRange:rawTime.trim(),
      status:'upcoming',
      minutesUntilStart:diff
     };
    }
   }
  }
 }
 return bestUpcoming;
}

export function autoClassForSchools<T extends ScheduleClassCandidate>(
 versions:readonly TimetableVersion[],
 defaultTimes:readonly string[],
 bySchool:Record<string,readonly string[]>|undefined,
 classes:readonly T[],
 now:Date
):T|undefined{
 return suggestClassForSchedule(versions,defaultTimes,bySchool,classes,now,{upcomingWindowMinutes:0})?.cls;
}

