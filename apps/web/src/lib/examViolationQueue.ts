import type{ExamViolationRequest}from'../../../../packages/shared/src/exam';
export const EXAM_QUEUE_KEY='ic3-exam-violation-queue';
export function readExamQueue(storage:Pick<Storage,'getItem'>=localStorage):ExamViolationRequest[]{
 try{const value=JSON.parse(storage.getItem(EXAM_QUEUE_KEY)||'[]');return Array.isArray(value)?value.filter(item=>item&&typeof item.eventId==='string'&&typeof item.attemptId==='string'&&typeof item.topicId==='string'):[];}catch{return[];}
}
export function enqueueExamViolation(input:ExamViolationRequest,storage:Pick<Storage,'getItem'|'setItem'>=localStorage):ExamViolationRequest[]{
 const queue=[...readExamQueue(storage),input];storage.setItem(EXAM_QUEUE_KEY,JSON.stringify(queue));return queue;
}
export function removeExamQueue(storage:Pick<Storage,'setItem'>=localStorage){storage.setItem(EXAM_QUEUE_KEY,'[]');}
export async function flushExamViolationQueue(send:(input:ExamViolationRequest)=>Promise<unknown>,storage:Pick<Storage,'getItem'|'setItem'>=localStorage):Promise<void>{
 const queue=readExamQueue(storage);
 for(let index=0;index<queue.length;index++){
  try{await send(queue[index]);storage.setItem(EXAM_QUEUE_KEY,JSON.stringify(queue.slice(index+1)));}catch{return;}
 }
}
