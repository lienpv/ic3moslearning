import {it,expect} from 'vitest';
import {parseStudentLine,validClassName,sortStudents} from '../../../packages/shared/src/students';
it('parses pasted names and notes without losing later semicolons',()=>{
 expect(parseStudentLine('  Nguyễn An ; Lớp ghép 3.1 ')).toEqual({fullName:'Nguyễn An',note:'Lớp ghép 3.1'});
 expect(parseStudentLine('Trần Bình ; a ; b')).toEqual({fullName:'Trần Bình',note:'a ; b'});
 expect(parseStudentLine('   ')).toBeNull();expect(parseStudentLine('; ghi chú')).toBeNull();
});
it('validates class names and sorts note groups before students without notes',()=>{
 expect(validClassName('4.G3469')).toBeNull();for(const name of ['','4/6','2.1'])expect(validClassName(name)).toBeTruthy();
 const list=[{fullName:'Trần Bình',note:''},{fullName:'Lê An',note:'Ghép 4'},{fullName:'Nguyễn Bình',note:'Ghép 3'}];
 expect(sortStudents(list).map(s=>s.fullName)).toEqual(['Lê An','Nguyễn Bình','Trần Bình']);expect(list[0].fullName).toBe('Trần Bình');
});
