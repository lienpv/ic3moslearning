export interface QuestionRow {
 id:string; qtype:'mc'|'cb'|'grid'; required:boolean;
 options:{text:string}[];
 rows:{text:string;correct:string|null;points:number}[]|null;
 answer:number[]; points:number;
}
export type StudentAnswer=number[];
export interface QuestionResult {questionId:string;earned:number;max:number}
const validPoints=(value:number)=>Number.isFinite(value)&&value>=0;

export function gradeQuestion(question:QuestionRow,answer:unknown):QuestionResult {
 const scoredRows=question.qtype==='grid'?(question.rows||[]).filter(row=>row.correct!==null&&validPoints(row.points)):[];
 const max=question.qtype==='grid'?scoredRows.reduce((sum,row)=>sum+row.points,0):validPoints(question.points)?question.points:0;
 const result:QuestionResult={questionId:question.id,earned:0,max:Number.isFinite(max)?max:0};
 const state=inspectStudentAnswer(question,answer);
 if(state==='blank'||state==='invalid')return result;
 const selected=answer as number[];
 if(question.qtype==='grid'){
  result.earned=(question.rows||[]).reduce((sum,row,index)=>sum+(row.correct!==null&&validPoints(row.points)&&selected[index]>=0&&question.options[selected[index]]?.text===row.correct?row.points:0),0);
 }else if(selected.length===question.answer.length&&selected.every(index=>question.answer.includes(index))){
  result.earned=result.max;
 }
 result.earned=Math.min(result.max,result.earned);
 return result;
}
export function gradeAttempt(questions:QuestionRow[],answers:Record<string,unknown>):{score:number;perQuestion:{questionId:string;earned1000:number;max1000:number}[]} {
 const results=questions.map(question=>gradeQuestion(question,Object.hasOwn(answers,question.id)?answers[question.id]:undefined));
 // Scale before summing so even large finite weights cannot overflow the total.
 const scale=results.reduce((largest,result)=>Math.max(largest,result.max),0);
 const max=scale>0?results.reduce((sum,result)=>sum+result.max/scale,0):0;
 const earned=scale>0?results.reduce((sum,result)=>sum+result.earned/scale,0):0;
 const normalized=(points:number)=>max>0?points/scale/max*1000:0;
 return {
  score:max>0?Math.min(1000,Math.max(0,Math.round(earned/max*1000))):0,
  perQuestion:results.map(result=>({questionId:result.questionId,earned1000:Math.round(normalized(result.earned)*10)/10,max1000:Math.round(normalized(result.max)*10)/10})),
 };
}
export function assertQuizReady(questions:QuestionRow[]):void {
 const fail=()=>{throw Error('QUIZ_NOT_READY');};
 if(!Array.isArray(questions)||!questions.length)fail();
 const ids=new Set<string>();let hasPoints=false;
 for(const question of questions){
  if(!question||typeof question.id!=='string'||!question.id.trim()||ids.has(question.id)||!['mc','cb','grid'].includes(question.qtype)||!validPoints(question.points))fail();
  ids.add(question.id);
  if(!Array.isArray(question.options)||!question.options.length||!question.options.every(option=>option&&typeof option.text==='string'&&option.text.trim().length>0))fail();
  if(question.qtype==='grid'){
   if(!Array.isArray(question.rows)||!question.rows.length)fail();
   for(const row of question.rows!){
    if(!row||typeof row.text!=='string'||!row.text.trim()||typeof row.correct!=='string'||!row.correct.trim()||!validPoints(row.points)||question.options.filter(option=>option.text===row.correct).length!==1)fail();
    if(row.points>0)hasPoints=true;
   }
   if(!Number.isFinite(question.rows!.reduce((sum,row)=>sum+row.points,0)))fail();
  }else{
   if(inspectStudentAnswer(question,question.answer)!=='complete')fail();
   if(question.points>0)hasPoints=true;
  }
 }
 if(!hasPoints)fail();
}
import { inspectStudentAnswer } from '@ic3/shared';
