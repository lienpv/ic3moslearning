import type {ExamAction,ExamSettings} from '../../../../packages/shared/src/exam.ts';
export interface RawExamSettings{on?:unknown;maxViolations?:unknown;lockMinutes?:unknown;action?:unknown;fullscreen?:unknown;aiEnabledBeforeExam?:unknown;updatedAt?:unknown}
export interface ExamRuntimeState{count:number;state:'run'|'dead';lockUntil:string|null;lastAt?:string|null}
export const clamp=(value:number,min:number,max:number,fallback:number)=>Number.isFinite(value)?Math.max(min,Math.min(max,Math.trunc(value))):fallback;
export function clampSettings(raw:RawExamSettings):ExamSettings{
 const action:ExamAction=raw.action==='lock'||raw.action==='close'||raw.action==='redo'?raw.action:'redo';
 return{on:raw.on===true,maxViolations:clamp(typeof raw.maxViolations==='number'?raw.maxViolations:3,1,20,3),lockMinutes:clamp(typeof raw.lockMinutes==='number'?raw.lockMinutes:5,1,120,5),action,fullscreen:raw.fullscreen===true,aiEnabledBeforeExam:typeof raw.aiEnabledBeforeExam==='boolean'?raw.aiEnabledBeforeExam:null,updatedAt:typeof raw.updatedAt==='string'?raw.updatedAt:null};
}
export function deduped(lastAt:string|null|undefined,now:string):boolean{
 if(!lastAt)return false;
 const delta=new Date(now).getTime()-new Date(lastAt).getTime();
 return Number.isFinite(delta)&&delta>=0&&delta<1500;
}
export function applyViolation(state:ExamRuntimeState,settings:ExamSettings,now:string,lastAt?:string|null):{state:ExamRuntimeState;deduped:boolean;becameDead:boolean}{
 if(state.state==='dead')return{state,deduped:false,becameDead:false};
 if(deduped(lastAt,now))return{state,deduped:true,becameDead:false};
 const count=Math.min(settings.maxViolations,state.count+1),becameDead=count>=settings.maxViolations;
 if(!becameDead)return{state:{...state,count,state:'run',lockUntil:null},deduped:false,becameDead:false};
 const lockUntil=settings.action==='lock'?new Date(new Date(now).getTime()+settings.lockMinutes*60000).toISOString():null;
 return{state:{...state,count,state:'dead',lockUntil},deduped:false,becameDead:true};
}
export function canRedo(state:ExamRuntimeState,settings:ExamSettings,now:string):boolean{
 if(state.state!=='dead')return true;
 if(settings.action==='redo')return true;
 if(settings.action==='close')return false;
 if(!state.lockUntil)return false;
 return new Date(now).getTime()>=new Date(state.lockUntil).getTime();
}
