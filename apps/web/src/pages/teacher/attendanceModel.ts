import {attState,isActive,type Period} from '../../../../../packages/shared/src/periods';
import {SLOTS,type SlotCode} from '../../../../../packages/shared/src/roster';
export interface AttendanceStudent{id:string;fullName:string;periods:Period[]}
export interface AttendanceSession{id:string;day:string;n:number;slot:SlotCode|'';periods:1|2;makeUpFor:string|null;absent:string[];unknown:string[];source:'web'|'import';savedAt:number}
export interface AttendanceData{locked:boolean;loginMode?:'attendance'|'pin'|'free';students:AttendanceStudent[];sessions:AttendanceSession[]}
export interface AttendanceDraft{day:string;n:number;slot:SlotCode|'';periods:1|2;makeUpFor:string|null;present:Record<string,boolean>;off:string[];supplement:{studentId:string;from:string}[];unknown:string[];copiedFrom:string}
export const todayVN=()=>new Date(Date.now()+7*60*60*1000).toISOString().slice(0,10);
export const displayDay=(day:string)=>day?day.slice(8,10)+'/'+day.slice(5,7):'';
export const displayTime=(time:number)=>new Date(time).toLocaleTimeString('vi-VN',{timeZone:'Asia/Ho_Chi_Minh',hour:'2-digit',minute:'2-digit'});
export function previousDay(day:string){const date=new Date(day+'T00:00:00Z');date.setUTCDate(date.getUTCDate()-1);return date.toISOString().slice(0,10);}
export function compareSessions(a:AttendanceSession,b:AttendanceSession){return a.day.localeCompare(b.day)||((a.slot?SLOTS.indexOf(a.slot):99)-(b.slot?SLOTS.indexOf(b.slot):99))||a.n-b.n;}
export function newAttendanceDraft(data:AttendanceData|null,day:string,periods:1|2=2):AttendanceDraft{
 const last=data?.sessions.filter(session=>session.day===day&&!session.makeUpFor).sort(compareSessions).at(-1);
 return {day,n:0,slot:'',periods:last?.periods??periods,makeUpFor:null,present:Object.fromEntries((data?.students??[]).map(student=>[student.id,isActive(student.periods,day)&&!last?.absent.includes(student.id)])),off:[],supplement:[],unknown:[],copiedFrom:last?(last.slot||'lần '+last.n):''};
}
export function editAttendanceDraft(data:AttendanceData,session:AttendanceSession):AttendanceDraft{
 return {day:session.day,n:session.n,slot:session.slot,periods:session.periods,makeUpFor:session.makeUpFor,present:Object.fromEntries(data.students.map(student=>[student.id,isActive(student.periods,session.makeUpFor??session.day)&&!session.absent.includes(student.id)])),off:[],supplement:[],unknown:[...session.unknown],copiedFrom:''};
}
export function attendanceCell(student:AttendanceStudent,session:AttendanceSession){
 if(attState(student.periods,session.makeUpFor??session.day).state!=='on')return {value:'none',label:'–'};
 if(session.unknown.includes(student.id))return {value:'unknown',label:'?'};
 return session.absent.includes(student.id)?{value:'absent',label:'v'}:{value:'present',label:'x'};
}
export function draftCell(student:AttendanceStudent,draft:AttendanceDraft){
 if(!isActive(student.periods,draft.makeUpFor||draft.day))return {value:'none',label:'–'};
 if(draft.off.includes(student.id))return {value:'off',label:'N'};
 return draft.present[student.id]?{value:'present',label:'x'}:{value:'absent',label:'v'};
}
export function attendanceCounts(students:AttendanceStudent[],cell:(student:AttendanceStudent)=>{value:string}){
 const counts={present:0,absent:0,off:0};for(const student of students){const state=cell(student).value;if(state==='present'||state==='absent'||state==='off')counts[state]++;}return counts;
}
