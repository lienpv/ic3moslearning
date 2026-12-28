export type ExamViolationKind='chuot_phai'|'roi_trang'|'toan_man_hinh'|'phim_tat';
export type ExamAction='redo'|'lock'|'close';
export interface ExamSettings{on:boolean;maxViolations:number;lockMinutes:number;action:ExamAction;fullscreen:boolean;aiEnabledBeforeExam:boolean|null;updatedAt:string|null}
export interface ExamState{off?:true;count?:number;max?:number;state?:'run'|'dead';lockUntil?:string|null;action?:ExamAction;fullscreen?:boolean;cancelledAttemptId?:string|null;now:string}
export interface ExamViolationRequest{eventId:string;attemptId:string;topicId:string;kind:ExamViolationKind}
export interface ExamRedoRequest{topicId:string}
export interface ExamTeacherResetRequest{studentId:string;topicId:string;day:string}
