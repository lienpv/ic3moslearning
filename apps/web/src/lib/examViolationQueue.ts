import type{ExamViolationRequest}from'../../../../packages/shared/src/exam';
import{ApiError}from'./api';
export const EXAM_QUEUE_KEY='ic3-exam-violation-queue';
const key=(owner:string)=>owner?EXAM_QUEUE_KEY+':'+encodeURIComponent(owner):EXAM_QUEUE_KEY;
type Store=Pick<Storage,'getItem'|'setItem'>;
const flushing=new WeakMap<Store,Map<string,Promise<void>>>();
export function readExamQueue(storage:Pick<Storage,'getItem'>=localStorage,owner=''):ExamViolationRequest[]{
 try{const value=JSON.parse(storage.getItem(key(owner))||'[]');return Array.isArray(value)?value.filter(item=>item&&typeof item.eventId==='string'&&typeof item.attemptId==='string'&&typeof item.topicId==='string'&&['chuot_phai','roi_trang','toan_man_hinh','phim_tat'].includes(item.kind)):[];}catch{return[];}
}
export function enqueueExamViolation(input:ExamViolationRequest,storage:Store=localStorage,owner=''):ExamViolationRequest[]{
 const queue=readExamQueue(storage,owner);if(!queue.some(row=>row.eventId===input.eventId))queue.push(input);
 storage.setItem(key(owner),JSON.stringify(queue));return queue;
}
export function removeExamQueue(storage:Pick<Storage,'setItem'>=localStorage,owner=''){storage.setItem(key(owner),'[]');}
export function flushExamViolationQueue(send:(input:ExamViolationRequest)=>Promise<unknown>,storage:Store=localStorage,owner=''):Promise<void>{
 let runs=flushing.get(storage);if(!runs){runs=new Map();flushing.set(storage,runs);}const previous=runs.get(owner);if(previous)return previous;
 const work=(async()=>{
  for(const input of readExamQueue(storage,owner)){
   try{await send(input);}catch(error){if(!(error instanceof ApiError)||![400,404,409,410].includes(error.status))return;}
   // Read again so events appended while the request was in flight are preserved.
   storage.setItem(key(owner),JSON.stringify(readExamQueue(storage,owner).filter(row=>row.eventId!==input.eventId)));
  }
 })().finally(()=>runs!.delete(owner));runs.set(owner,work);return work;
}
