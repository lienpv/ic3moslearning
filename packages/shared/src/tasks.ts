import type {TimetableVersion} from './timetable';
export interface StudentSchedule{classId:string;className:string;schoolId?:string;schoolName?:string;schoolLabel?:string;times:string[];versions:TimetableVersion[]}
export interface StudentTaskItem{topicId:string;chude:string;test:string;times:number;thr:number;done:number}
export interface StudentTask{no:number;reported:boolean;reportedAt?:string|null;items:StudentTaskItem[]}
export interface StudentToday{className?:string;grade?:number;day:string;schedule?:StudentSchedule;topics:{id:string;chude:string;test:string;programId?:string;programTitle?:string}[];tasks:StudentTask[];history:{attemptId:string|null;topicId:string;chude:string;test:string;score:number|null;status?:'done'|'cancelled';passed:boolean|null;submittedAt:string;taskNo:number}[]}
