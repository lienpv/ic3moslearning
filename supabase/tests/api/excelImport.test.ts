import {expect,it} from 'vitest';
import {IMPORT_HEADERS,parseImportWorkbook,formIdFromEditLink,type WorkbookSheet} from '../../../packages/shared/src/excelImport';
const book=():WorkbookSheet[]=>[
 {sheet:'HuongDan',data:[['Không nhập dữ liệu ở đây']]},
 {sheet:'LopHoc',data:[[...IMPORT_HEADERS.LopHoc],['4.G1',4,'Lớp ghép']]},
 {sheet:'HocSinh',data:[[...IMPORT_HEADERS.HocSinh],['4.G1','001','  Nguyễn   An  ',''],['4.G1','002','Nguyễn An','Ghi chú riêng']]},
 {sheet:'BoDe',data:[[...IMPORT_HEADERS.BoDe],['DE1',4,'Thiết bị','Bàn phím','https://docs.google.com/forms/d/FORM_ID_12345/edit?usp=sharing']]},
];
it('reads class/student/topic metadata and keeps original IDs/notes without executing cell values',()=>{
 const result=parseImportWorkbook(book());expect(result.issues).toEqual([]);
 expect(result.data.classes).toEqual([{name:'4.G1',grade:4,note:'Lớp ghép',row:2}]);
 expect(result.data.students.map(student=>[student.externalId,student.sourceName,student.fullName])).toEqual([['001','Nguyễn An','Nguyễn An A'],['002','Nguyễn An','Nguyễn An B']]);
 expect(result.data.topics[0]).toMatchObject({externalId:'DE1',grade:4,formId:'FORM_ID_12345'});
});
it('reports exact sheet/row/column for missing fields and mismatched class grade',()=>{
 const sheets=book();sheets[1].data[1][1]=3;sheets[2].data[1][2]='';
 const result=parseImportWorkbook(sheets);
 expect(result.issues).toContainEqual(expect.objectContaining({sheet:'LopHoc',row:2,column:'Khối'}));
 expect(result.issues).toContainEqual(expect.objectContaining({sheet:'HocSinh',row:2,column:'Họ và tên'}));
});
it('rejects duplicate student identity and unknown class references',()=>{
 const sheets=book();sheets[2].data[2][1]='001';sheets[2].data.push(['4.9','003','Học sinh khác','']);
 const result=parseImportWorkbook(sheets);
 expect(result.issues.some(issue=>issue.row===3&&issue.column==='Mã học sinh')).toBe(true);
 expect(result.issues.some(issue=>issue.row===4&&issue.column==='Mã lớp')).toBe(true);
});
it('accepts numeric student codes but preserves leading zeros from text cells',()=>{
 const sheets=book();sheets[2].data[1][1]=1;
 expect(parseImportWorkbook(sheets).data.students.map(student=>student.externalId)).toEqual(['1','002']);
});
it('requires all headers and rejects an empty/oversized or malformed workbook',()=>{
 const sheets=book();sheets[2].data[0]=['Mã lớp','Họ và tên'];
 expect(parseImportWorkbook(sheets).issues.some(issue=>issue.row===1&&issue.column==='Mã học sinh')).toBe(true);
 for(const value of [null,{},[],[{sheet:'HocSinh',data:'not-rows'}]])expect(parseImportWorkbook(value).issues.length).toBeGreaterThan(0);
 const many=book();many[2].data=Array.from({length:2100},()=>['4.G1','001','Tên','']);
 expect(parseImportWorkbook(many).issues.some(issue=>issue.message.includes('2000'))).toBe(true);
});
it('accepts only editable Form document links rather than published or short links',()=>{
 expect(formIdFromEditLink('https://docs.google.com/forms/d/FORM_ID_12345/edit')).toBe('FORM_ID_12345');
 for(const link of ['https://forms.gle/abc','https://docs.google.com/forms/d/e/1FAIpQLS/viewform','https://foreign.example/forms/d/FORM_ID_12345/edit','http://docs.google.com/forms/d/FORM_ID_12345/edit']){
  expect(()=>formIdFromEditLink(link)).toThrow('link chỉnh sửa');
 }
});
it('reports duplicate topic codes and never turns a Form link into ready questions',()=>{
 const sheets=book();sheets[3].data.push([...sheets[3].data[1]]);
 const result=parseImportWorkbook(sheets);
 expect(result.issues.some(issue=>issue.sheet==='BoDe'&&issue.row===3&&issue.column==='Mã đề')).toBe(true);
 expect(Object.hasOwn(result.data.topics[0]||{},'questions')).toBe(false);
});
it('imports students against existing classes without requiring or modifying a LopHoc sheet',()=>{
 const students=book().filter(s=>s.sheet==='HocSinh');
 const result=parseImportWorkbook(students,{scope:'students',existingClasses:[{name:'4.G1',grade:4}]});
 expect(result.issues).toEqual([]);expect(result.data.classes).toEqual([]);expect(result.data.students).toHaveLength(2);
});
it('rejects populated sheets belonging to another feature instead of silently importing them',()=>{
 for(const scope of ['classes','students','topics'] as const){
  const result=parseImportWorkbook(book(),{scope,existingClasses:[{name:'4.G1',grade:4}]});
  expect(result.issues.some(i=>i.message.includes('chức năng'))).toBe(true);
 }
});
it('allows independent class/topic templates and still rejects unknown student class references',()=>{
 expect(parseImportWorkbook(book().filter(s=>s.sheet==='LopHoc'),{scope:'classes'}).issues).toEqual([]);
 expect(parseImportWorkbook(book().filter(s=>s.sheet==='BoDe'),{scope:'topics'}).issues).toEqual([]);
 const bad=parseImportWorkbook(book().filter(s=>s.sheet==='HocSinh'),{scope:'students',existingClasses:[]});
 expect(bad.issues.some(i=>i.column==='Mã lớp')).toBe(true);
});
