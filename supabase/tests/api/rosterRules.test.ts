import {it,expect} from 'vitest';
import {parseBirthDate,formatBirthDateVN,parseStudentLine,validClassName,sortStudents,compareClassNames,sortClasses,compareStudentNames,sortStudentsByName} from '../../../packages/shared/src/students';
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
it('sorts classes naturally by numeric order and students by Vietnamese given name',()=>{
 expect(['4.10','4.2','4.1','4.9','4.11','4.12','4.G3469'].sort(compareClassNames)).toEqual(['4.1','4.2','4.9','4.10','4.11','4.12','4.G3469']);
 expect(sortClasses([{name:'4.10',grade:4},{name:'3.10',grade:3},{name:'4.2',grade:4},{name:'3.2',grade:3}]).map(c=>c.name)).toEqual(['3.2','3.10','4.2','4.10']);
 const students=[{fullName:'Trần Minh Dũng'},{fullName:'Nguyễn Văn An'},{fullName:'Lê Thị Bình'},{fullName:'Phạm Hoàng Anh'},{fullName:'Đỗ Gia Bảo'},{fullName:'Hoàng Gia Ân'}];
 expect(sortStudentsByName(students).map(s=>s.fullName)).toEqual(['Nguyễn Văn An','Phạm Hoàng Anh','Hoàng Gia Ân','Đỗ Gia Bảo','Lê Thị Bình','Trần Minh Dũng']);
 expect(compareStudentNames('Nguyễn Thị An','Nguyễn Văn An')).toBeLessThan(0);
});
