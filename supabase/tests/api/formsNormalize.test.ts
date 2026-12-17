import {expect,it} from 'vitest';
import {normalizeForm} from '../../functions/api/forms/normalize';
const choice=(id:string,type='RADIO',correct=['B'])=>({itemId:id,title:'Chọn đáp án',questionItem:{question:{questionId:'q'+id,required:true,choiceQuestion:{type,options:[{value:'A'},{value:'B'}]},grading:{pointValue:20,correctAnswers:{answers:correct.map(value=>({value}))}}}}});
const form=(items:unknown[])=>({formId:'source123456',info:{title:'Đề nguồn'},settings:{quizSettings:{isQuiz:true}},items});
it('maps answer indices exactly and preserves required, checkbox and dropdown weights',()=>{
 const result=normalizeForm(form([choice('a'),choice('b','CHECKBOX',['A','B']),choice('c','DROP_DOWN')]));
 expect(result.issues).toEqual([]);expect(result.rawTotal).toBe(60);
 expect(result.questions.map(q=>[q.legacyId,q.qtype,q.answer,q.required,q.points])).toEqual([['10','mc',[1],true,20],['11','cb',[0,1],true,20],['12','mc',[1],true,20]]);
});
it('converts hexadecimal item IDs to decimal IDs used by legacy hotspots and history without changing grid row IDs',()=>{
 expect(normalizeForm(form([choice('1a')])).questions[0].legacyId).toBe('26');
 expect(normalizeForm(form([choice('ffffffff')])).questions[0].legacyId).toBe('4294967295');
 expect(normalizeForm(form([choice('not-hex')])).issues.length).toBeGreaterThan(0);
});
it('preserves each grid row key, points and IDs without using group total as every row weight',()=>{
 const result=normalizeForm(form([{itemId:'d',title:'Bảng',questionGroupItem:{grid:{columns:{type:'RADIO',options:[{value:'Đúng'},{value:'Sai'}]}},questions:[{questionId:'r1',required:true,rowQuestion:{title:'Dòng 1'},grading:{pointValue:10,correctAnswers:{answers:[{value:'Đúng'}]}}},{questionId:'r2',required:true,rowQuestion:{title:'Dòng 2'},grading:{pointValue:30,correctAnswers:{answers:[{value:'Sai'}]}}}]}}]));
 expect(result.issues).toEqual([]);expect(result.rawTotal).toBe(40);
 expect(result.questions[0].rows).toEqual([{sourceId:'r1',text:'Dòng 1',correct:'Đúng',points:10},{sourceId:'r2',text:'Dòng 2',correct:'Sai',points:30}]);
});
it('keeps missing keys and unsupported questions visible as blockers, excluding only ungraded identity fields',()=>{
 const broken=choice('x');broken.questionItem.question.grading.correctAnswers.answers=[];
 const result=normalizeForm(form([{itemId:'info',title:'Họ và tên',questionItem:{question:{questionId:'i',required:true,textQuestion:{}}}},broken,{itemId:'text',title:'Giải thích',questionItem:{question:{questionId:'t',textQuestion:{}}}}]));
 expect(result.skippedIdentity).toBe(1);expect(result.questions).toHaveLength(1);expect(result.issues.some(i=>i.itemId==='x')).toBe(true);expect(result.issues.some(i=>i.itemId==='text')).toBe(true);
});
it('retains standalone, inline and choice images for download, and rejects ambiguous matching keys',()=>{
 const item=choice('a');Object.assign(item.questionItem,{image:{contentUri:'https://lh3.googleusercontent.com/inline'}});Object.assign(item.questionItem.question.choiceQuestion.options[1],{image:{contentUri:'https://lh3.googleusercontent.com/option'}});
 const result=normalizeForm(form([{itemId:'img',imageItem:{image:{contentUri:'https://lh3.googleusercontent.com/before'}}},item]));
 expect(result.questions[0].image).toBe('https://lh3.googleusercontent.com/inline');expect(result.media).toHaveLength(3);expect(result.issues.some(i=>i.itemId==='a')).toBe(true); // two distinct prompt images need explicit layout support
 const duplicate=choice('b');duplicate.questionItem.question.choiceQuestion.options[0].value='B';expect(normalizeForm(form([duplicate])).issues.length).toBeGreaterThan(0);
});
it('blocks non-quizzes, branching, checkbox grids and mixed required rows instead of silently changing semantics',()=>{
 const item=choice('a');Object.assign(item.questionItem.question.choiceQuestion.options[0],{goToSectionId:'later'});
 expect(normalizeForm(form([item])).issues.length).toBeGreaterThan(0);
 expect(normalizeForm({...form([choice('x')]),settings:{}}).issues.length).toBeGreaterThan(0);
 const grid={itemId:'g',title:'Bảng',questionGroupItem:{grid:{columns:{type:'CHECKBOX',options:[{value:'A'}]}},questions:[{questionId:'r',required:false,rowQuestion:{title:'R'},grading:{pointValue:10,correctAnswers:{answers:[{value:'A'}]}}}]}};
 expect(normalizeForm(form([grid])).issues.length).toBeGreaterThan(0);
});
