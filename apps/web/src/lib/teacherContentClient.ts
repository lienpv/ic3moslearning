import type {TeacherTopic} from '../../../../packages/shared/src/teacherCatalog';
export interface QuestionDraft{qtype:'mc'|'cb'|'grid';required:boolean;body:string;image:string|null;options:{text:string;image:string|null}[];rows:{text:string;correct:string;points:number}[]|null;answer:number[];points:number}
export interface TeacherQuestion extends QuestionDraft{id:string;position:number}
export interface QuestionContext{questions:TeacherQuestion[];etag:string}
export interface TopicContext{topic:TeacherTopic;etag:string}

import {apiFetch} from './api';
export const contentPath=(id:string)=>'/api/teacher/topics/'+encodeURIComponent(id);
export async function loadQuestionContext(id:string):Promise<QuestionContext>{const value=await apiFetch<QuestionContext>(contentPath(id)+'/questions');if(!value||!Array.isArray(value.questions)||typeof value.etag!=='string'||!value.etag)throw Error('Chưa tải được phiên bản bộ đề. Hãy tải lại.');return value;}
export function writtenTopicId(value:unknown):string{if(value&&typeof value==='object'){const row=value as {id?:unknown;topicId?:unknown;topic?:{id?:unknown}};const id=row.id??row.topicId??row.topic?.id;if(typeof id==='string'&&id)return id;}throw Error('Chưa xác nhận được bộ đề đã lưu. Hãy thử lại cùng yêu cầu.');}
