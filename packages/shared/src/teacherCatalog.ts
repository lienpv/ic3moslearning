export interface TeacherClass {id:string;name:string;grade:number;note:string;locked:boolean;students:number}
export interface TeacherStudent {id:string;classId:string;externalId:string|null;fullName:string;birthDate?:string|null;note:string;active?:boolean}
export interface TeacherTopic {id:string;externalId:string|null;grade:number;subject:string;title:string;kind:'shared'|'teacher';formId:string|null;ready:boolean;questions:number;programId?:string;subjectId?:string;programTitle?:string;ownerId?:string|null;effectiveScope?:'private'|'school'|'system';effectiveSchoolId?:string|null;version?:number;canEdit?:boolean;canShare?:boolean}
export interface TeacherCatalog {actorId?:string;classes:TeacherClass[];students:TeacherStudent[];topics:TeacherTopic[]}
export interface SchoolRecord {id:string;name:string;code:string|null;address:string;phone:string;note:string;aiEnabled:boolean;examEnabled:boolean;teachers:number;classes:number;students:number;createdAt:string}
export interface SchoolsResponse {canManage:boolean;currentSchoolId:string;schools:SchoolRecord[]}
