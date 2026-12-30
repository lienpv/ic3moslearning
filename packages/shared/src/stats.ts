import {compareClassNames} from './students.ts';
import {isActive,Period} from './periods.ts';
import {SLOTS,SlotCode} from './roster.ts';
import {daySessions,TimetableVersion,versionFor} from './timetable.ts';

export interface TeachingSession{day:string;className:string;slot:SlotCode|'';periods:1|2;makeUp:boolean}
export interface TeachingGrid{
 weeks:{days:{date:string;cells:({className:string;makeUp:boolean}|null)[];total:number}[];total:number}[];
 monthTotal:number;
}

function monthDates(month:string):string[]{
 const match=/^(\d{4})-(\d{2})$/.exec(month);
 if(!match)return [];
 const year=Number(match[1]),monthNo=Number(match[2]);
 if(monthNo<1||monthNo>12)return [];
 const dates:string[]=[];
 for(let day=1;day<=31;day++){
  const date=new Date(Date.UTC(year,monthNo-1,day));
  if(date.getUTCMonth()!==monthNo-1)break;
  dates.push(date.toISOString().slice(0,10));
 }
 return dates;
}

export function teachingGrid(input:{month:string;today:string;sessions:TeachingSession[];versions:TimetableVersion[];assume:boolean}):TeachingGrid{
 const dates=monthDates(input.month);
 let monthTotal=0;
 const weeksMap=new Map<string,{date:string;cells:({className:string;makeUp:boolean}|null)[];total:number}[]>();
 for(const date of dates){
  const weekday=new Date(date+'T00:00:00Z').getUTCDay();
  if((weekday===0||weekday===6)&&!input.sessions.some(session=>session.day===date))continue;
  const keyDate=new Date(date+'T00:00:00Z');
  keyDate.setUTCDate(keyDate.getUTCDate()-((weekday+6)%7));
  const key=keyDate.toISOString().slice(0,10);
  if(!weeksMap.has(key))weeksMap.set(key,[]);
  const week=weeksMap.get(key)!;
  week.push({date,cells:Array.from({length:SLOTS.length},()=>null),total:0});
 }
 const covered=new Set<string>();
 for(const session of input.sessions){
  if(!session.day.startsWith(input.month))continue;
  const day=weeksMap.values().next().value;
  void day;
  for(const week of weeksMap.values()){
   const row=week.find(day=>day.date===session.day);
   if(!row)continue;
   if(!session.slot){
    row.total+=session.periods;monthTotal+=session.periods;covered.add(session.day+'|'+session.className+'|');continue;
   }
   const start=SLOTS.indexOf(session.slot);
   if(start<0)continue;
   for(let offset=0;offset<session.periods&&start+offset<SLOTS.length;offset++){
    row.cells[start+offset]={className:session.className,makeUp:session.makeUp};
    covered.add(session.day+'|'+session.className+'|'+SLOTS[start+offset]);
   }
   row.total+=session.periods;monthTotal+=session.periods;
  }
 }
 if(input.assume){
  for(const date of dates){
   if(date<input.today)continue;
   const weekday=new Date(date+'T00:00:00Z').getUTCDay();
   if(weekday<1||weekday>5)continue;
   const version=versionFor(input.versions,date);
   if(!version)continue;
   let row:{date:string;cells:({className:string;makeUp:boolean}|null)[];total:number}|undefined;
   for(const week of weeksMap.values()){row=week.find(day=>day.date===date);if(row)break;}
   if(!row)continue;
   for(const session of daySessions(version,date)){
    if(covered.has(date+'|'+session.cls+'|'))continue;
    const start=SLOTS.indexOf(session.slot);
    if(session.periods===2&&start>=SLOTS.length-1)continue;
    let blocked=false;
    for(let offset=0;offset<session.periods;offset++){
     if(row.cells[start+offset])blocked=true;
    }
    if(blocked)continue;
    for(let offset=0;offset<session.periods;offset++)row.cells[start+offset]={className:session.cls,makeUp:false};
    row.total+=session.periods;monthTotal+=session.periods;
    for(let offset=0;offset<session.periods;offset++)covered.add(date+'|'+session.cls+'|'+SLOTS[start+offset]);
   }
  }
 }
 const weeks=[...weeksMap.entries()].sort(([a],[b])=>a.localeCompare(b)).map(([,days])=>{
  const total=days.reduce((sum,day)=>sum+day.total,0);
  return {days,total};
 });
 return {weeks,monthTotal};
}

export interface HeadcountClass{id:string;name:string;students:{periods:Period[]}[]}
export interface HeadcountReport{
 rows:{classId:string;className:string;initial:number;current:number;delta:number;reasons:string[];note:string}[];
 total:{initial:number;current:number;delta:number};
}

export function headcountReport(input:{month:string;classes:HeadcountClass[];notes:Record<string,string>}):HeadcountReport{
 const month=input.month;
 if(!/^\d{4}-\d{2}$/.test(month))throw Error('Tháng chưa hợp lệ');
 const [year,monthNo]=month.split('-').map(Number);
 const last=new Date(Date.UTC(year,monthNo,0)).toISOString().slice(0,10);
 const previous=new Date(Date.UTC(year,monthNo-1,0)).toISOString().slice(0,10);
 const rows=input.classes.map(cls=>{
  const initial=cls.students.filter(student=>isActive(student.periods,previous)).length;
  const current=cls.students.filter(student=>isActive(student.periods,last)).length;
  const grouped=new Map<string,number>();
  for(const student of cls.students){
   const periods=[...student.periods].sort((a,b)=>(a.from||'').localeCompare(b.from||''));
   const starts=periods.filter(period=>period.from&&period.from.startsWith(month));
   starts.forEach((period)=>{
    const earlier=periods.some(p=>p!==period&&(p.from===null||p.from<period.from!));
    const label=earlier?'học lại':'bổ sung';
    const key=`+1 ${label} ${period.from!.slice(8,10)}/${monthNo.toString().padStart(2,'0')}`;
    grouped.set(key,(grouped.get(key)||0)+1);
   });
   for(const period of periods){
    if(period.off&&period.off.startsWith(month)){
     const lastDay=period.off;
     const key=`-1 nghỉ học ${lastDay.slice(8,10)}/${monthNo.toString().padStart(2,'0')}`;
     grouped.set(key,(grouped.get(key)||0)+1);
    }
   }
  }
  const reasons=[...grouped.entries()].map(([key,count])=>{
   if(key.startsWith('+1 '))return key.replace('+1',`+${count}`);
   if(key.startsWith('-1 '))return key.replace('-1',`-${count}`);
   return key;
  }).sort();
  return {classId:cls.id,className:cls.name,initial,current,delta:current-initial,reasons,note:input.notes[cls.id]||''};
 }).sort((a,b)=>compareClassNames(a.className,b.className));
 const initial=rows.reduce((sum,row)=>sum+row.initial,0),current=rows.reduce((sum,row)=>sum+row.current,0);
 return {rows,total:{initial,current,delta:current-initial}};
}

