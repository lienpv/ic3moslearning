export interface PublicQuizQuestion {
 id:string;qtype:'mc'|'cb'|'grid';body:string;required:boolean;image:string|null;
 options:{i:number;text:string;image:string|null}[];rows:{i:number;text:string}[]|null;
}
export interface StudentAttempt {
 attemptId:string;versionId:string;status:'active';seed:number;taskNo?:number;threshold?:number|null;day:string;expiresAt:string;now:string;seq:number;
 topic:{id:string;chude:string;test:string};questions:PublicQuizQuestion[];answers:Record<string,unknown>;
}
export interface SubmissionResult {attemptId:string;score:number;max:1000;passed:boolean|null;threshold:number|null;submittedAt:string}
