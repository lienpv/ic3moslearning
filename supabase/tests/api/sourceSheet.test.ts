import {it,expect} from 'vitest';
import {parseSourceSheet} from '../../../tools/import/sourceSheet';
const book=()=>[{sheet:'Topic',data:[['Khối','Chủ đề','Test','Link Form','Mã','Type'],[4,'Thiết bị','Bàn phím','https://docs.google.com/forms/d/FORM_ID_12345/edit','DE1',0]]},{sheet:'Students',data:[['Lớp','Họ và tên'],['4.2','  Nguyễn   An  '],['4.2','Trần Bình ; Ghép 3']]}];
it('reads the actual legacy Sheet structure, preserving shared provenance and notes',()=>{
 const result=parseSourceSheet(book(),'source-id');expect(result.issues).toEqual([]);expect(result.classes).toEqual([{name:'4.2',grade:4,note:''}]);expect(result.students[1]).toMatchObject({fullName:'Trần Bình',note:'Ghép 3'});expect(result.topics[0]).toMatchObject({id:'DE1',kind:'shared',formId:'FORM_ID_12345'});
});
it('keeps generated identities stable across sorting and Unicode/whitespace normalization',()=>{
 const a=book(),b=book();b[1].data=[b[1].data[0],b[1].data[2],['4.2','Nguyễn An']];
 const first=parseSourceSheet(a,'source-id'),second=parseSourceSheet(b,'source-id');expect(second.students.find(s=>s.fullName==='Nguyễn An')!.externalId).toBe(first.students[0].externalId);expect(first.students[0].externalId.length).toBeLessThanOrEqual(64);
});
it('fails closed on ambiguous names without IDs, duplicate topic codes and unsupported Forms links/types',()=>{
 const b=book();b[1].data.push(['4.2','Nguyễn An']);b[0].data.push([4,'A','B','https://forms.gle/x','DE1',9]);const result=parseSourceSheet(b,'source-id');expect(result.issues.some(i=>i.sheet==='Students'&&i.message.includes('trùng'))).toBe(true);expect(result.issues.some(i=>i.sheet==='Topic'&&i.column==='Mã')).toBe(true);expect(result.issues.some(i=>i.column==='Link Form')).toBe(true);expect(result.issues.some(i=>i.column==='Type')).toBe(true);
});
