import { describe, expect, it } from 'vitest';
import { gradeAttempt, gradeQuestion, assertQuizReady, type QuestionRow } from '../../functions/api/grading/grade';
import { validateStudentAnswers } from '@ic3/shared';

const mc = (change: Partial<QuestionRow> = {}): QuestionRow => ({ id:'mc', qtype:'mc', required:true, options:[{text:'A'},{text:'B'},{text:'C'}], rows:null, answer:[1], points:30, ...change });
const cb = mc({id:'cb',qtype:'cb',answer:[0,2],points:70});
const grid = mc({id:'grid',qtype:'grid',answer:[],points:999,rows:[{text:'R1',correct:'B',points:10},{text:'R2',correct:'A',points:10},{text:'R3',correct:null,points:10}]});

describe('authoritative grading without student input mutation',()=>{
 it('grades single choice only when exactly one original index matches',()=>{
  expect(gradeQuestion(mc(),[1])).toEqual({questionId:'mc',earned:30,max:30});
  for(const answer of [[0],[1,2],[],[1,1]]) expect(gradeQuestion(mc(),answer).earned).toBe(0);
 });
 it('grades checkbox as a complete set and rejects duplicate selections',()=>{
  const selection=[2,0];expect(gradeQuestion(cb,selection).earned).toBe(70);expect(selection).toEqual([2,0]);
  for(const answer of [[0],[0,1,2],[0,0,2],[]])expect(gradeQuestion(cb,answer).earned).toBe(0);
 });
 it('grades grid per row and excludes null-key rows from raw maximum',()=>{
  expect(gradeQuestion(grid,[1,0,-1])).toEqual({questionId:'grid',earned:20,max:20});
  expect(gradeQuestion(grid,[1,-1,2]).earned).toBe(10);
  expect(gradeQuestion(grid,[1,2,0]).earned).toBe(10);
 });
 it('gives zero for malformed input without throwing or accepting partial malformed grids',()=>{
  for(const question of [mc(),cb,grid])for(const answer of ['1',null,{},[-5],[9999],[1.5],[true],[NaN],[Infinity]]){
   expect(gradeQuestion(question,answer).earned).toBe(0);
  }
  for(const answer of [[1,0],[1,9999,-1],[1,0,-1,0],new Array(3)])expect(gradeQuestion(grid,answer).earned).toBe(0);
 });
 it('keeps skipped optional questions in the denominator, ignores unknown IDs and bounds the score',()=>{
  expect(gradeAttempt([mc(),{...cb,required:false}],{mc:[1],unknown:[0]})).toEqual({score:300,perQuestion:[{questionId:'mc',earned1000:300,max1000:300},{questionId:'cb',earned1000:0,max1000:700}]});
  expect(gradeAttempt([mc(),cb],{mc:[1],cb:[2,0]}).score).toBe(1000);
  expect(gradeAttempt([],{})).toEqual({score:0,perQuestion:[]});
  expect(gradeAttempt([mc({points:0})],{mc:[1]}).score).toBe(0);
  expect(gradeAttempt([mc({id:'toString'})],{}).score).toBe(0);
 });
 it('rounds total once and details to one decimal place',()=>{
  const result=gradeAttempt([mc({id:'a',points:1}),mc({id:'b',points:2})],{a:[1]});
  expect(result.score).toBe(333);expect(result.perQuestion[0]).toEqual({questionId:'a',earned1000:333.3,max1000:333.3});
  expect(gradeAttempt([mc({points:Number.MAX_VALUE}),{...cb,points:Number.MAX_VALUE}],{mc:[1]}).score).toBe(500);
 });
});

describe('readiness before an attempt is created',()=>{
 it('accepts a complete mc/cb/grid quiz, including optional questions',()=>{
  expect(()=>assertQuizReady([mc(),cb,{...grid,rows:grid.rows!.slice(0,2)}])).not.toThrow();
 });
 it('blocks unsupported hotspots and incomplete legacy data instead of silently dropping questions',()=>{
  for(const questions of [[],[mc({answer:[]})],[mc({answer:[999]})],[mc({answer:[1,1]})],[mc({points:-1})],[mc({points:NaN})],[mc({points:Infinity})],[mc({points:0})],[mc(),mc()],[grid],[{...grid,rows:[]}],[{...grid,rows:[{text:'R',correct:'Missing',points:10}]}],[{...grid,rows:[{text:'R',correct:'',points:10}]}],[mc({qtype:'hot' as QuestionRow['qtype']})],[{...cb,required:false,answer:[]}]]){
   expect(()=>assertQuizReady(questions)).toThrow('QUIZ_NOT_READY');
  }
 });
});

describe('shared completion validation for browser and server',()=>{
 it('defaults required to true and lists only unanswered required questions',()=>{
  const questions=[mc(),{...cb,required:false},{...grid,required:undefined}];
  expect(validateStudentAnswers(questions,{mc:[1],grid:[1,-1,0]})).toEqual({complete:false,missingQuestionIds:['grid'],invalidQuestionIds:[]});
  expect(validateStudentAnswers(questions,{mc:[0],grid:[0,0,0]}).complete).toBe(true);
  expect(validateStudentAnswers([mc({required:false})],{}).complete).toBe(true);
 });
 it('requires every grid row even when its grading key is null',()=>{
  expect(validateStudentAnswers([grid],{grid:[1,0,-1]}).missingQuestionIds).toEqual(['grid']);
  expect(validateStudentAnswers([grid],{grid:[1,0,2]}).complete).toBe(true);
 });
 it('rejects invalid optional answers and permits blank or partial optional rows',()=>{
  const question={...grid,required:false};
  expect(validateStudentAnswers([question],{grid:[1,-1,-1]}).complete).toBe(true);
  expect(validateStudentAnswers([question],{grid:[1,999,0]})).toEqual({complete:false,missingQuestionIds:[],invalidQuestionIds:['grid']});
  expect(validateStudentAnswers([{...cb,required:false}],{cb:[0,0]}).invalidQuestionIds).toEqual(['cb']);
 });
});
