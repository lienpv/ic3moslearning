import {expect,it} from 'vitest';
import {validateQuestion} from '../../functions/api/lib/questionRules';
import type {QuestionInput} from '../../../packages/shared/src/teacherContent';

const mc:QuestionInput={qtype:'mc',body:'Chọn đáp án',options:[{text:'A'},{text:'B'}],answer:[0],points:5};

it('requires exactly one MC key, at least one unique CB key and valid choice indices',()=>{
 expect(validateQuestion({...mc,answer:[0,1]})).toContain('đúng một đáp án');
 expect(validateQuestion({...mc,qtype:'cb',answer:[]})).toContain('ít nhất một đáp án');
 expect(validateQuestion({...mc,qtype:'cb',answer:[0,0]})).toContain('trùng');
 expect(validateQuestion({...mc,answer:[2]})).toContain('trùng');
});

it('requires every grid row to have a matching answer and positive points regardless of required',()=>{
 const grid:QuestionInput={qtype:'grid',required:false,body:'Ghép',options:[{text:'Vào'},{text:'Ra'}],rows:[{text:'Thiết bị',correct:'Vào',points:2}],points:2};
 expect(validateQuestion(grid)).toBeNull();
 expect(validateQuestion({...grid,rows:[{text:'Thiết bị',correct:'',points:2}]})).toContain('Dòng 1');
 expect(validateQuestion({...grid,rows:[{text:'Thiết bị',correct:'Khác',points:2}]})).toContain('Dòng 1');
 expect(validateQuestion({...grid,rows:[{text:'Thiết bị',correct:'Vào',points:0}]})).toContain('Dòng 1');
 expect(validateQuestion({...grid,points:3})).toContain('Tổng điểm');
});

it('accepts omitted required as a defaultable value but rejects URL media references',()=>{
 expect(validateQuestion(mc)).toBeNull();
 expect(validateQuestion({...mc,image:'https://example.test/secret.png'})).toContain('đường dẫn ảnh');
 expect(validateQuestion({...mc,options:[{text:'A',image:'teacher/invalid'},{text:'B'}]})).toContain('ảnh lựa chọn');
});
