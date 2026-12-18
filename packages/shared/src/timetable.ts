import {SLOTS,SlotCode} from './roster';

export interface TimetableVersion{name:string;from:string;cells:Record<'1'|'2'|'3'|'4'|'5',string[]>}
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
 const day=new Date(Date.UTC(now.getFullYear(),now.getMonth(),now.getDate())).toISOString().slice(0,10);
 const version=versionFor(versions,day);
 if(!version)return null;
 const weekday=new Date(day+'T00:00:00Z').getUTCDay();
 if(weekday<1||weekday>5)return null;
 const minutes=now.getHours()*60+now.getMinutes();
 const index=times.findIndex(time=>{
  const match=/^(\d{1,2})h(\d{2})-(\d{1,2})h(\d{2})$/.exec(time);
  if(!match)return false;
  const start=Number(match[1])*60+Number(match[2]),end=Number(match[3])*60+Number(match[4]);
  return minutes>=start&&minutes<=end;
 });
 if(index<0||index>=SLOTS.length)return null;
 return version.cells[String(weekday) as '1'|'2'|'3'|'4'|'5'][index]||null;
}
