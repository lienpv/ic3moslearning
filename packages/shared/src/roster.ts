import {isActive,Period} from './periods';

export type SlotCode='S1'|'S2'|'S3'|'S4'|'S5'|'C1'|'C2'|'C3';
export const SLOTS:readonly SlotCode[]=['S1','S2','S3','S4','S5','C1','C2','C3'];
export interface SessionLite{n:number;slot:SlotCode|'';periods:1|2;makeUpFor:string|null;savedAt:number;absent:string[]}
export interface RosterStudent{id:string;fullName:string;periods:Period[]}

export function rosterFor(input:{locked:boolean;today:string;students:RosterStudent[];sessionsToday:SessionLite[]}):{status:'open'|'chua';students:{id:string;fullName:string}[]}{
 const active=(student:RosterStudent)=>isActive(student.periods,input.today);
 if(!input.locked)return {status:'open',students:input.students.filter(active).map(({id,fullName})=>({id,fullName}))};
 if(!input.sessionsToday.length)return {status:'chua',students:[]};
 const hasUnslotted=input.sessionsToday.some(session=>session.slot==='');
 const selected=[...input.sessionsToday].sort((a,b)=>{
 if(hasUnslotted)return a.savedAt-b.savedAt||a.n-b.n;
 if(a.slot!==b.slot)return SLOTS.indexOf(a.slot as SlotCode)-SLOTS.indexOf(b.slot as SlotCode);
 return a.savedAt-b.savedAt||a.n-b.n;
 }).at(-1)!;
 const absent=new Set(selected.absent);
 const students=input.students.filter(student=>{
 if(absent.has(student.id)||!active(student))return false;
 if(selected.makeUpFor){
 const start=student.periods.map(period=>period.from).filter((value):value is string=>value!==null).sort()[0];
 if(start&&start>selected.makeUpFor)return false;
 if(selected.makeUpFor>=input.today)return false;
 }
 return true;
 }).map(({id,fullName})=>({id,fullName}));
 return {status:'open',students};
}

export function validateSession(input:{day:string;slot:SlotCode|'';periods:number;makeUpFor:string|null;others:{n:number;slot:SlotCode|'';periods:1|2}[];self:number}):string|null{
 if(!/^\d{4}-\d{2}-\d{2}$/.test(input.day))return 'Ngày buổi học chưa hợp lệ.';
 if(input.makeUpFor&&(input.makeUpFor>=input.day))return 'Ngày bù phải trước ngày buổi điểm danh.';
 if(input.periods!==1&&input.periods!==2)return 'Buổi học phải có 1 hoặc 2 tiết.';
 if(input.slot==='')return null;
 const start=SLOTS.indexOf(input.slot);
 if(start<0)return 'Tiết học chưa hợp lệ.';
 if(input.periods===2&&start>=SLOTS.length-1)return 'Buổi 2 tiết không được bắt đầu ở tiết cuối của buổi.';
 const ownSlots=SLOTS.slice(start,start+input.periods);
 if(input.periods===2&&(ownSlots[0].startsWith('S')!==ownSlots[1].startsWith('S')))return 'Hai tiết liên tiếp phải thuộc cùng buổi sáng hoặc chiều.';
 for(const other of input.others){
  if(other.n===input.self)return 'Số buổi trùng với buổi khác trong cùng ngày.';
  if(!other.slot)continue;
  const otherStart=SLOTS.indexOf(other.slot);
  const otherSlots=SLOTS.slice(otherStart,otherStart+other.periods);
  if(ownSlots.some(slot=>otherSlots.includes(slot)))return 'Buổi học trùng tiết với buổi khác trong cùng ngày.';
 }
 return null;
}
