import type {TeacherTopic} from './teacherCatalog';
import type {GridAnswerRow,HotRegionValue,QuestionOption,QuestionType} from './teacherContent';
export type BankScope='private'|'school'|'system';
export type BankEntityKind='programs'|'subjects'|'tests';
export interface BankAccess {ownerId:string|null;scope:BankScope;scopeSchoolId:string|null;effectiveScope:BankScope;effectiveSchoolId:string|null;version:number;canEdit:boolean;canShare:boolean}
export interface BankProgram extends BankAccess{id:string;title:string;grade:number}
export interface BankSubject extends BankAccess{id:string;programId:string;title:string;grade:number}
export type BankTest=TeacherTopic&BankAccess&{programId:string;subjectId:string;programTitle:string};
export interface QuestionBankCatalog{programs:BankProgram[];subjects:BankSubject[];tests:BankTest[];schools?:{id:string;name:string}[]}
export interface BankShareInput{requestId:string;kind:BankEntityKind;items:{id:string;version:number}[];scope:BankScope;schoolId?:string|null}
export interface BankCopyInput{requestId:string;sourceVersion:number;targetSubjectId:string;title?:string}

export interface BankHistoryPreview{topicId:string;title:string;version:number;ready:boolean;stateHash:string;attempts:number;activeAttempts:number;submissions:number;drafts:number;versions:number;reports:number;students:number;classes:number}
export interface BankSourceQuestion{id:string;topicId:string;subjectId:string;subject:string;topicTitle:string;programId:string;programTitle:string;effectiveScope:BankScope;position:number;qtype:QuestionType;body:string;options:QuestionOption[];rows:GridAnswerRow[]|null;answer:number[]|HotRegionValue;points:number;image:string|null;required:boolean}
