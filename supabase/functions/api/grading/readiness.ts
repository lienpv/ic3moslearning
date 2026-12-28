import {assertQuizReady,type QuestionRow} from './grade.ts';
export interface ReadyQuestion extends QuestionRow{body:string;image:string|null}
export function assertStartableQuestions(questions:ReadyQuestion[]){assertQuizReady(questions);if(!questions.every(q=>typeof q.body==='string'&&q.body.trim()&&typeof q.required==='boolean'))throw Error('QUIZ_NOT_READY');if(questions.some(q=>q.image||q.options.some(o=>(o as {image?:unknown}).image)))throw Error('QUIZ_MEDIA_NOT_READY');}
