import{apiFetch}from'./api';
import type{ExamSettings,ExamState,ExamViolationRequest}from'../../../../packages/shared/src/exam';

export interface ExamViolationRow{studentId:string;name:string;classId:string;topicId:string;count:number;state:'run'|'dead';lockUntil:string|null;log:{kind:string;at:string}[]}
export const examClient={
 getStudentState(topicId:string){return apiFetch<ExamState>(`/api/student/exam/state?topicId=${encodeURIComponent(topicId)}`);},
 reportViolation(input:ExamViolationRequest){return apiFetch<ExamState>('/api/student/exam/violation',{method:'POST',body:JSON.stringify(input)});},
 redo(topicId:string){return apiFetch<{ok:true}>('/api/student/exam/redo',{method:'POST',body:JSON.stringify({topicId})});},
 getTeacherSettings(){return apiFetch<ExamSettings>('/api/teacher/exam');},
 saveTeacherSettings(input:Omit<ExamSettings,'aiEnabledBeforeExam'|'updatedAt'>){return apiFetch<ExamSettings>('/api/teacher/exam',{method:'PUT',body:JSON.stringify(input)});},
 listViolations(day:string,classId?:string){const query=new URLSearchParams({day});if(classId)query.set('classId',classId);return apiFetch<ExamViolationRow[]>(`/api/teacher/exam/violations?${query}`);},
 reset(studentId:string,topicId:string,day:string){return apiFetch<{ok:true}>('/api/teacher/exam/reset',{method:'POST',body:JSON.stringify({studentId,topicId,day})});},
};
