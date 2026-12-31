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

export interface ScheduleBlock{
 classId:string;
 className:string;
 schoolId:string;
 schoolLabel:string;
 startIndex:number;
 endIndex:number;
 startSlot:SlotCode;
 periodLabel:string;
 startMinutes:number;
 endMinutes:number;
 timeRangeLabel:string;
}

export interface LiveScheduleStatus{
 status:'current'|'upcoming'|'idle';
 block:ScheduleBlock|null;
 remainingSeconds:number;
 countdownLabel:string;
 clockLabel:string;
}

function formatPeriodClock(totalMinutes:number):string{
 const h=Math.floor(totalMinutes/60),m=totalMinutes%60;
 return `${String(h).padStart(2,'0')}h${String(m).padStart(2,'0')}`;
}

export function formatCountdownMMSS(totalSeconds:number):string{
 const clamped=Math.max(0,Math.floor(totalSeconds));
 const mins=Math.floor(clamped/60),secs=clamped%60;
 return `${String(mins).padStart(2,'0')}:${String(secs).padStart(2,'0')}`;
}

function formatPeriodLabel(startIndex:number,endIndex:number):string{
 const nums=Array.from({length:endIndex-startIndex+1},(_,k)=>startIndex+k+1);
 return `TIẾT ${nums.join('+')}`;
}

function resolveTimesForClass(
 cls:ScheduleClassCandidate|undefined,
 defaultTimes:readonly string[],
 bySchool:Record<string,readonly string[]>|undefined,
 fallbackConfiguredTimes:readonly string[],
 index:number
):string{
 if(!cls)return fallbackConfiguredTimes?.[index]||'';
 const ownTimes=cls.schoolId&&hasConfiguredTimes(bySchool?.[cls.schoolId])?bySchool![cls.schoolId]:undefined;
 const parentTimes=!ownTimes&&cls.parentSchoolId&&hasConfiguredTimes(bySchool?.[cls.parentSchoolId])?bySchool![cls.parentSchoolId]:undefined;
 const schoolTimes=ownTimes??parentTimes??fallbackConfiguredTimes;
 const candidateRaw=schoolTimes?.[index]||'';
 return parsePeriodRange(candidateRaw)!==null?candidateRaw:(!ownTimes?(defaultTimes?.[index]||''):'');
}

export function buildDailyScheduleBlocks<T extends ScheduleClassCandidate>(
 versions:readonly TimetableVersion[],
 defaultTimes:readonly string[],
 bySchool:Record<string,readonly string[]>|undefined,
 classes:readonly T[],
 now:Date,
 options?:{onlyMatchedClasses?:boolean}
):ScheduleBlock[]{
 if(!versions.length)return [];
 const schoolNow=new Date(now.getTime()+7*60*60*1000),day=schoolNow.toISOString().slice(0,10);
 const version=versionFor(versions,day);
 if(!version)return [];
 const weekday=new Date(day+'T00:00:00Z').getUTCDay();
 if(weekday<1||weekday>5)return [];
 const minutes=schoolNow.getUTCHours()*60+schoolNow.getUTCMinutes();
 const cells=version.cells[String(weekday) as '1'|'2'|'3'|'4'|'5']||[];
 const fallbackConfiguredTimes=hasConfiguredTimes(defaultTimes)
  ?defaultTimes
  :(bySchool?Object.values(bySchool).find(hasConfiguredTimes):undefined)??defaultTimes;

 const blocks:ScheduleBlock[]=[];
 const norm=(s:string)=>s.normalize('NFC').trim().replace(/\s+/g,' ').toLocaleLowerCase('vi');

 for(let index=0;index<SLOTS.length;index++){
  const cell=(cells[index]||'').trim();
  if(!cell)continue;
  const candidates=matchClassesByName(classes,cell);
  let chosen:T|undefined;
  let chosenRange:{start:number;end:number}|null=null;

  if(candidates.length){
   const parsed=candidates.map(cls=>({
    cls,
    range:parsePeriodRange(resolveTimesForClass(cls,defaultTimes,bySchool,fallbackConfiguredTimes,index))
   })).filter((item):item is {cls:T;range:{start:number;end:number}}=>item.range!==null);
   if(!parsed.length)continue;
   const active=parsed.find(item=>minutes>=item.range.start&&minutes<item.range.end);
   const upcoming=parsed
    .filter(item=>item.range.start>minutes)
    .sort((a,b)=>a.range.start-b.range.start)[0];
   const best=active??upcoming??parsed[0];
   chosen=best.cls;
   chosenRange=best.range;
  }else{
   if(options?.onlyMatchedClasses)continue;
   chosenRange=parsePeriodRange(resolveTimesForClass(undefined,defaultTimes,bySchool,fallbackConfiguredTimes,index));
   if(!chosenRange)continue;
  }

  const classId=chosen?.id||'';
  const className=chosen?.name||cell;
  const schoolId=chosen?.schoolId||'';
  const schoolLabel=chosen?(chosen.schoolLabel||chosen.schoolName||''):'';
  const prev=blocks.at(-1);
  const sameSession=prev&&SLOTS[index][0]===SLOTS[prev.endIndex][0];
  const sameClass=prev&&(classId&&prev.classId?classId===prev.classId:norm(className)===norm(prev.className));
  if(prev&&prev.endIndex+1===index&&sameSession&&sameClass&&chosenRange.start>=prev.endMinutes){
   prev.endIndex=index;
   prev.endMinutes=chosenRange.end;
   prev.periodLabel=formatPeriodLabel(prev.startIndex,prev.endIndex);
   prev.timeRangeLabel=`${formatPeriodClock(prev.startMinutes)} – ${formatPeriodClock(prev.endMinutes)}`;
   continue;
  }

  blocks.push({
   classId,
   className,
   schoolId,
   schoolLabel,
   startIndex:index,
   endIndex:index,
   startSlot:SLOTS[index],
   periodLabel:formatPeriodLabel(index,index),
   startMinutes:chosenRange.start,
   endMinutes:chosenRange.end,
   timeRangeLabel:`${formatPeriodClock(chosenRange.start)} – ${formatPeriodClock(chosenRange.end)}`
  });
 }

 return blocks;
}

export function liveScheduleStatus<T extends ScheduleClassCandidate>(
 versions:readonly TimetableVersion[],
 defaultTimes:readonly string[],
 bySchool:Record<string,readonly string[]>|undefined,
 classes:readonly T[],
 now:Date,
 options?:{upcomingWindowMinutes?:number;onlyMatchedClasses?:boolean}
):LiveScheduleStatus{
 const schoolNow=new Date(now.getTime()+7*60*60*1000);
 const hh=schoolNow.getUTCHours(),mm=schoolNow.getUTCMinutes(),ss=schoolNow.getUTCSeconds();
 const clockLabel=`${String(hh).padStart(2,'0')}:${String(mm).padStart(2,'0')}:${String(ss).padStart(2,'0')}`;
 const nowSeconds=hh*3600+mm*60+ss;
 const blocks=buildDailyScheduleBlocks(versions,defaultTimes,bySchool,classes,now,{onlyMatchedClasses:options?.onlyMatchedClasses});

 for(const block of blocks){
  const startSec=block.startMinutes*60,endSec=block.endMinutes*60;
  if(nowSeconds>=startSec&&nowSeconds<endSec){
   const remainingSeconds=endSec-nowSeconds;
   return {
    status:'current',
    block,
    remainingSeconds,
    countdownLabel:formatCountdownMMSS(remainingSeconds),
    clockLabel
   };
  }
 }

 const upcomingWindow=options?.upcomingWindowMinutes??45;
 if(upcomingWindow>0){
  let best:ScheduleBlock|null=null;
  let bestDiff=Infinity;
  for(const block of blocks){
   const startSec=block.startMinutes*60;
   if(startSec>nowSeconds){
    const diff=startSec-nowSeconds;
    if(diff<=upcomingWindow*60&&diff<bestDiff){
     best=block;
     bestDiff=diff;
    }
   }
  }
  if(best){
   return {
    status:'upcoming',
    block:best,
    remainingSeconds:bestDiff,
    countdownLabel:formatCountdownMMSS(bestDiff),
    clockLabel
   };
  }
 }

 return {status:'idle',block:null,remainingSeconds:0,countdownLabel:'',clockLabel};
}

export function liveStudentScheduleStatus(
 schedule:{classId:string;className:string;schoolId?:string;schoolName?:string;schoolLabel?:string;times:readonly string[];versions:readonly TimetableVersion[]}|undefined,
 now:Date,
 options?:{upcomingWindowMinutes?:number}
):LiveScheduleStatus{
 if(!schedule)return liveScheduleStatus([],[],undefined,[],now,options);
 const bySchool=schedule.schoolId?{[schedule.schoolId]:schedule.times}:undefined;
 const classes=[{
  id:schedule.classId,
  name:schedule.className,
  schoolId:schedule.schoolId,
  schoolName:schedule.schoolName,
  schoolLabel:schedule.schoolLabel
 }];
 return liveScheduleStatus(schedule.versions,schedule.times,bySchool,classes,now,{...options,onlyMatchedClasses:true});
}

