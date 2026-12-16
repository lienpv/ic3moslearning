import {createHash} from 'node:crypto';
import {formIdFromEditLink,normalizeImportName,type WorkbookSheet,type ImportIssue} from '../../packages/shared/src/excelImport';
import {parseStudentLine,validClassName} from '../../packages/shared/src/students';
export interface SourceSheetData{
 sourceId:string;issues:ImportIssue[];classes:{name:string;grade:number;note:string}[];
 students:{className:string;externalId:string;fullName:string;note:string}[];
 topics:{id:string;grade:number;subject:string;title:string;kind:'shared'|'teacher';formId:string}[];
}
const clean=(v:unknown)=>typeof v==='string'?v.normalize('NFC').trim().replace(/\s+/g,' '):typeof v==='number'?String(v):'';
export function parseSourceSheet(book:WorkbookSheet[],sourceId:string):SourceSheetData{
 const result:SourceSheetData={sourceId,issues:[],classes:[],students:[],topics:[]};
 const issue=(sheet:string,row:number,column:string,message:string)=>result.issues.push({sheet,row,column,message});
 function sheet(name:string,headers:string[]){const matches=book.filter(s=>s.sheet===name);if(matches.length!==1){issue(name,1,'','Cần đúng một sheet '+name);return [];}const data=matches[0].data;headers.forEach((header,i)=>{if(clean(data[0]?.[i])!==header)issue(name,1,header,'Tiêu đề cột nguồn chưa đúng.');});return data.slice(1);}
 const classes=new Set<string>(),names=new Set<string>(),codes=new Set<string>();
 sheet('Students',['Lớp','Họ và tên']).forEach((row,index)=>{
  if(row.every(v=>!clean(v)))return;const className=clean(row[0]),parsed=parseStudentLine(clean(row[1]));
  if(validClassName(className))issue('Students',index+2,'Lớp','Mã lớp nguồn chưa hợp lệ.');
  if(!parsed||parsed.fullName.length>120||parsed.note.length>1000){issue('Students',index+2,'Họ và tên','Họ tên hoặc ghi chú nguồn chưa hợp lệ.');return;}
  const key=className+'\0'+normalizeImportName(parsed.fullName);if(names.has(key))issue('Students',index+2,'Họ và tên','Tên trùng trong lớp nhưng nguồn chưa có mã học sinh; cần đối chiếu danh tính.');names.add(key);
  if(!classes.has(className)){classes.add(className);result.classes.push({name:className,grade:Number(className[0]),note:''});}
  const externalId='GS-'+createHash('sha256').update(sourceId+'\0'+key).digest('hex').slice(0,40);
  result.students.push({className,externalId,...parsed});
 });
 sheet('Topic',['Khối','Chủ đề','Test','Link Form','Mã','Type']).forEach((row,index)=>{
  if(row.every(v=>!clean(v)))return;const [gradeText,subject,title,link,id,type]=row.map(clean),grade=Number(gradeText);
  if(![3,4,5].includes(grade))issue('Topic',index+2,'Khối','Khối nguồn phải là 3, 4, 5.');
  if(!id||id.length>64||!/^[A-Za-z0-9_-]+$/.test(id)||codes.has(id))issue('Topic',index+2,'Mã','Mã đề thiếu, không hợp lệ hoặc trùng.');codes.add(id);
  if(!subject||subject.length>200||!title||title.length>200)issue('Topic',index+2,'Test','Cần chủ đề/tên bộ đề tối đa 200 ký tự.');
  if(type!=='0'&&type!=='1')issue('Topic',index+2,'Type','Type chỉ nhận 0 (kho chung) hoặc 1 (giáo viên).');
  let formId='';try{formId=formIdFromEditLink(link);}catch{issue('Topic',index+2,'Link Form','Cần link chỉnh sửa Google Forms.');}
  result.topics.push({id,grade,subject,title,formId,kind:type==='0'?'shared':'teacher'});
 });
 return result;
}
