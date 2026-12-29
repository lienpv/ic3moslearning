import {it,expect} from 'vitest';
import {parseBirthDate,formatBirthDateVN,parseStudentLine,validClassName,sortStudents} from '../../../packages/shared/src/students';
it('parses pasted names and notes without losing later semicolons',()=>{
 expect(parseStudentLine('  Nguyễn An ; Lớp ghép 3.1 ')).toEqual({fullName:'Nguyễn An',note:'Lớp ghép 3.1'});
 expect(parseStudentLine('Trần Bình ; a ; b')).toEqual({fullName:'Trần Bình',note:'a ; b'});
 expect(parseStudentLine('Lê Cúc ; 15/08/2016 ; Ghép 3')).toEqual({fullName:'Lê Cúc',birthDate:'2016-08-15',note:'Ghép 3'});
 expect(parseStudentLine('Phạm Dũng ; 2016-09-01')).toEqual({fullName:'Phạm Dũng',birthDate:'2016-09-01',note:''});
 expect(parseBirthDate('31/02/2016')).toBeNull();
 expect(formatBirthDateVN('2016-08-15')).toBe('15/08/2016');
 expect(parseStudentLine('   ')).toBeNull();expect(parseStudentLine('; ghi chú')).toBeNull();
});
it('validates class names and sorts note groups before students without notes',()=>{
 expect(validClassName('4.G3469')).toBeNull();for(const name of ['','4/6','2.1'])expect(validClassName(name)).toBeTruthy();
 const list=[{fullName:'Trần Bình',note:''},{fullName:'Lê An',note:'Ghép 4'},{fullName:'Nguyễn Bình',note:'Ghép 3'}];
 expect(sortStudents(list).map(s=>s.fullName)).toEqual(['Lê An','Nguyễn Bình','Trần Bình']);expect(list[0].fullName).toBe('Trần Bình');
});
