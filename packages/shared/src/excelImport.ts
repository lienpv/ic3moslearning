import {parseBirthDate} from './students.ts';
export interface WorkbookSheet {sheet:string;data:unknown[][]}
export interface ImportClass {name:string;grade:number;note:string;row:number}
export interface ImportStudent {className:string;externalId:string;sourceName:string;fullName:string;birthDate?:string|null;note:string;row:number}
export interface ImportTopic {externalId:string;grade:number;subject:string;title:string;formId:string;row:number}
export interface ImportData {classes:ImportClass[];students:ImportStudent[];topics:ImportTopic[]}
export interface ImportIssue {sheet:string;row:number;column:string;message:string}
export type ImportScope='all'|'classes'|'students'|'topics';
export interface ImportOptions {scope?:ImportScope;existingClasses?:{name:string;grade:number}[]}
export interface ImportContext {
 classes:{name:string;grade:number;owned:boolean;students:{externalId:string|null;sourceName:string|null;fullName:string}[]}[];
 topics:{externalId:string}[];
}
export function planWorkbookImport(data:ImportData,context:ImportContext){
 const issues:ImportIssue[]=[],resolved:ImportData={...data,students:data.students.map(s=>({...s}))};
 const counts={newClasses:0,newStudents:0,existingStudents:0,newTopics:0};
 for(const cls of data.classes){
  const old=context.classes.find(c=>c.name===cls.name);
  if(!old)counts.newClasses++;
  else if(!old.owned||old.grade!==cls.grade)issues.push({sheet:'LopHoc',row:cls.row,column:'Mã lớp',message:'Lớp đã có thuộc giáo viên khác hoặc khác khối.'});
 }
 for(const student of resolved.students){
  const cls=context.classes.find(c=>c.name===student.className),old=cls?.students.find(s=>s.externalId===student.externalId);
  if(cls&&!cls.owned)issues.push({sheet:'HocSinh',row:student.row,column:'Mã lớp',message:'Lớp không thuộc quyền quản lý của bạn.'});
  if(old){
   counts.existingStudents++;student.fullName=old.fullName;
   if(!old.sourceName||normalizeImportName(old.sourceName)!==normalizeImportName(student.sourceName))issues.push({sheet:'HocSinh',row:student.row,column:'Mã học sinh',message:'Mã đã thuộc một học sinh khác. Giữ mã và tên gốc khi nhập lại.'});
   else student.sourceName=old.sourceName;
  }else counts.newStudents++;
 }
 for(const student of resolved.students){
  const collision=context.classes.find(c=>c.name===student.className)?.students.some(s=>s.externalId!==student.externalId&&normalizeImportName(s.fullName)===normalizeImportName(student.fullName));
  const duplicate=resolved.students.some(s=>s!==student&&s.className===student.className&&normalizeImportName(s.fullName)===normalizeImportName(student.fullName));
  if(collision||duplicate)issues.push({sheet:'HocSinh',row:student.row,column:'Họ và tên',message:'Tên hiển thị trùng dữ liệu đã có. Cần đối chiếu danh tính trước khi nhập.'});
 }
 for(const topic of data.topics)if(!context.topics.some(t=>t.externalId===topic.externalId))counts.newTopics++;
 return {data:resolved,issues,counts};
}
export const IMPORT_HEADERS={LopHoc:['Mã lớp','Khối','Ghi chú'],HocSinh:['Mã lớp','Mã học sinh','Họ và tên','Ghi chú'],BoDe:['Mã đề','Khối','Chủ đề','Tên bộ đề','Link chỉnh sửa Google Forms']} as const;
export const normalizeImportName=(name:string)=>name.normalize('NFC').trim().replace(/\s+/g,' ').toLowerCase();
export function formIdFromEditLink(value:string):string {
 try{
  const url=new URL(value),match=url.pathname.match(/^\/forms\/(?:u\/\d+\/)?d\/([A-Za-z0-9_-]{10,})\/edit\/?$/);
  if(url.protocol==='https:'&&url.hostname==='docs.google.com'&&!url.username&&!url.password&&match)return match[1];
 }catch{}
 throw Error('Dùng link chỉnh sửa Google Forms dạng https://docs.google.com/forms/d/.../edit.');
}
const headerKey=(value:string)=>value.normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/đ/gi,'d').toLowerCase().replace(/[^a-z0-9]/g,'');
const clean=(value:unknown)=>typeof value==='string'?value.normalize('NFC').trim().replace(/\s+/g,' '):typeof value==='number'&&Number.isInteger(value)?String(value):'';
const suffix=(value:number):string=>value>=26?suffix(Math.floor(value/26)-1)+String.fromCharCode(65+value%26):String.fromCharCode(65+value);
export function parseImportWorkbook(value:unknown,options:ImportOptions={}):{data:ImportData;issues:ImportIssue[]} {
 const data:ImportData={classes:[],students:[],topics:[]},issues:ImportIssue[]=[];
 const issue=(sheet:string,row:number,column:string,message:string)=>issues.push({sheet,row,column,message});
 if(!Array.isArray(value)||!value.length){issue('Tệp',1,'','Chọn file mẫu có dữ liệu để nhập.');return {data,issues};}
 let total=0;
 for(const raw of value){
  if(!raw||typeof raw!=='object'||typeof raw.sheet!=='string'||!Array.isArray(raw.data)||!raw.data.every(Array.isArray)){
   issue('Tệp',1,'','Cấu trúc workbook không hợp lệ.');return {data,issues};
  }
  total+=raw.data.length;
 }
 if(total>2000){issue('Tệp',1,'','Mỗi lần nhập tối đa 2000 dòng.');return {data,issues};}
 const scope=options.scope||'all',target={all:null,classes:'LopHoc',students:'HocSinh',topics:'BoDe'}[scope];
 const classIds=new Set<string>(scope==='students'?(options.existingClasses||[]).map(c=>c.name):[]),studentIds=new Set<string>(),topicIds=new Set<string>(),seenSheets=new Set<string>();
 for(const sheetName of ['LopHoc','HocSinh','BoDe'] as const){
  const matches=(value as WorkbookSheet[]).filter(sheet=>headerKey(sheet.sheet)===headerKey(sheetName));
  if(matches.length>1){issue(sheetName,1,'','Tên sheet bị trùng.');continue;}
  const sheet=matches[0];if(!sheet)continue;seenSheets.add(sheetName);
  if(target&&sheetName!==target){
   if(sheet.data.slice(1).some(row=>row.some(cell=>cell!==null&&cell!==undefined&&cell!=='')))issue(sheetName,2,'','Sheet có dữ liệu thuộc chức năng khác. Dùng file mẫu của chức năng đang mở.');
   continue;
  }
  const headers=(sheet.data[0]||[]).map(cell=>headerKey(clean(cell))),positions=IMPORT_HEADERS[sheetName].map(header=>headers.indexOf(headerKey(header)));
  const birthDateCol=sheetName==='HocSinh'?headers.indexOf(headerKey('Ngày sinh')):-1;
  positions.forEach((position,index)=>{if(position<0)issue(sheetName,1,IMPORT_HEADERS[sheetName][index],'Thiếu cột trong file mẫu.');});
  if(positions.includes(-1))continue;
  for(let index=1;index<sheet.data.length;index++){
   const original=sheet.data[index];if(original.every(cell=>cell===null||cell===undefined||cell===''))continue;
   const row=index+1,cells=positions.map(position=>clean(original[position]));
   const required=(column:number,max=200)=>{if(!cells[column]||cells[column].length>max){issue(sheetName,row,IMPORT_HEADERS[sheetName][column],`Cần nhập giá trị, tối đa ${max} ký tự.`);return false;}return true;};
   const grade=(column:number)=>{const number=Number(cells[column]);if(![3,4,5].includes(number))issue(sheetName,row,IMPORT_HEADERS[sheetName][column],'Khối phải là 3, 4 hoặc 5.');return number;};
   if(sheetName==='LopHoc'){
    const [name,,note]=cells,khoi=grade(1);
    if(!/^[345]\.[A-Za-z0-9-]{1,12}$/.test(name))issue(sheetName,row,'Mã lớp','Mã lớp dạng 4.1 hoặc 4.G1.');
    if(Number(name[0])!==khoi)issue(sheetName,row,'Khối','Khối không khớp mã lớp.');
    if(classIds.has(name))issue(sheetName,row,'Mã lớp','Mã lớp bị trùng.');classIds.add(name);
    if(note.length>1000)issue(sheetName,row,'Ghi chú','Ghi chú tối đa 1000 ký tự.');
    data.classes.push({name,grade:khoi,note,row});
   }else if(sheetName==='HocSinh'){
    const [className,externalId,sourceName,note]=cells;
    required(0,20);required(1,64);required(2,120);
    if(!classIds.has(className))issue(sheetName,row,'Mã lớp',scope==='students'?'Lớp chưa có. Tạo hoặc nhập lớp ở mục Lớp học trước.':'Thêm lớp tương ứng vào sheet LopHoc.');
    const key=className+'\0'+externalId;
    if(studentIds.has(key))issue(sheetName,row,'Mã học sinh','Mã học sinh trùng trong cùng lớp.');studentIds.add(key);
    if(note.length>1000)issue(sheetName,row,'Ghi chú','Ghi chú tối đa 1000 ký tự.');
    let birthDate:string|undefined;
    if(birthDateCol>=0){
     const rawBirth=original[birthDateCol];
     const hasBirth=rawBirth instanceof Date||(typeof rawBirth==='string'&&rawBirth.trim()!=='')||typeof rawBirth==='number';
     if(hasBirth){
      const parsed=parseBirthDate(rawBirth);
      if(!parsed)issue(sheetName,row,'Ngày sinh','Ngày sinh dạng dd/mm/yyyy hoặc yyyy-mm-dd.');
      else birthDate=parsed;
     }
    }
    data.students.push({className,externalId,sourceName,fullName:sourceName,...(birthDate?{birthDate}:{}),note,row});
   }else{
    const [externalId,,subject,title,link]=cells,khoi=grade(1);
    required(0,64);required(2,200);required(3,200);
    if(!/^[A-Za-z0-9_-]+$/.test(externalId))issue(sheetName,row,'Mã đề','Mã đề chỉ gồm chữ, số, gạch ngang hoặc gạch dưới.');
    if(topicIds.has(externalId))issue(sheetName,row,'Mã đề','Mã đề bị trùng.');topicIds.add(externalId);
    let formId='';try{formId=formIdFromEditLink(link);}catch(error){issue(sheetName,row,'Link chỉnh sửa Google Forms',(error as Error).message);}
    data.topics.push({externalId,grade:khoi,subject,title,formId,row});
   }
  }
 }
 const groups=new Map<string,ImportStudent[]>();
 for(const student of data.students){const key=student.className+'\0'+normalizeImportName(student.sourceName);const group=groups.get(key)||[];group.push(student);groups.set(key,group);}
 for(const group of groups.values())if(group.length>1)group.forEach((student,index)=>{student.fullName=student.sourceName+' '+suffix(index);});
 if(!seenSheets.size||data.classes.length+data.students.length+data.topics.length===0)issue('Tệp',1,'','Chưa có dữ liệu trong các sheet LopHoc, HocSinh hoặc BoDe.');
 return {data,issues};
}
