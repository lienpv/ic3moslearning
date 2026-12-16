export interface TeacherClass {id:string;name:string;grade:number;note:string;locked:boolean;students:number}
export interface TeacherStudent {id:string;classId:string;externalId:string|null;fullName:string;note:string;active?:boolean}
export interface TeacherTopic {id:string;externalId:string|null;grade:number;subject:string;title:string;kind:'shared'|'teacher';formId:string|null;ready:boolean;questions:number}
export interface TeacherCatalog {classes:TeacherClass[];students:TeacherStudent[];topics:TeacherTopic[]}
