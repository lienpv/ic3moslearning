export interface FormQuestion {
 legacyId:string;qtype:'mc'|'cb'|'grid';body:string;description:string;required:boolean;
 options:{text:string;image:string|null}[];rows:{sourceId:string;text:string;correct:string|null;points:number}[]|null;
 answer:number[];points:number;image:string|null;
}
export interface FormIssue {itemId:string;message:string}
export interface NormalizedForm {title:string;questions:FormQuestion[];issues:FormIssue[];media:string[];rawTotal:number;skippedIdentity:number}
// Google payloads are external data. Invalid shapes produce blockers, never executable content.
const obj=(v:unknown):Record<string,any>=>v&&typeof v==='object'&&!Array.isArray(v)?v:{};
const list=(v:unknown):any[]=>Array.isArray(v)?v:[];
const text=(v:unknown)=>typeof v==='string'?v:'';
const identity=/^\s*(họ và tên|chọn lớp|lớp|nhiệm vụ|số máy|email address|email)\s*$/i;
export function normalizeForm(raw:unknown):NormalizedForm {
 const form=obj(raw),result:NormalizedForm={title:text(obj(form.info).title),questions:[],issues:[],media:[],rawTotal:0,skippedIdentity:0};
 const issue=(itemId:string,message:string)=>result.issues.push({itemId,message});let pending:string|null=null;
 const image=(value:unknown,id:string)=>{const v=obj(value);if(!Object.keys(v).length)return null;const uri=text(v.contentUri);if(!uri){issue(id,'Ảnh nguồn chưa có địa chỉ tải.');return null;}result.media.push(uri);return uri;};
 if(obj(obj(form.settings).quizSettings).isQuiz!==true)issue('','Form chưa được đặt là bài kiểm tra có đáp án.');
 if(!Array.isArray(form.items)||!form.items.length||form.items.length>500)issue('','Số mục Forms phải từ 1 đến 500.');
 const ids=new Set<string>();
 for(const rawItem of list(form.items).slice(0,500)){
  const item=obj(rawItem),id=text(item.itemId),body=text(item.title),single=obj(item.questionItem),group=obj(item.questionGroupItem),q=obj(single.question);
  if(!/^[a-f0-9]{1,16}$/i.test(id)||ids.has(id))issue(id,'ID mục bị thiếu, không hợp lệ hoặc trùng.');ids.add(id);
  if(item.imageItem){const next=image(obj(item.imageItem).image,id);if(pending)issue(id,'Nhiều ảnh liên tiếp cần kiểm tra bố cục.');pending=next;continue;}
  if(item.textItem||item.pageBreakItem||item.videoItem){issue(id,'Mục bố cục/đoạn văn/video cần được kiểm tra trước khi nhập.');continue;}
  if(identity.test(body)&&!q.grading&&Object.keys(single).length){result.skippedIdentity++;continue;}
  if(!body.trim()||body.length>10000)issue(id,'Nội dung câu hỏi thiếu hoặc quá dài.');
  const prompt=image(single.image??group.image,id);if(prompt&&pending)issue(id,'Câu có cả ảnh rời và ảnh trong câu; cần kiểm tra bố cục.');
  const legacyId=/^[a-f0-9]{1,16}$/i.test(id)?BigInt('0x'+id).toString():id;
  const question:FormQuestion={legacyId,qtype:'mc',body,description:text(item.description),required:q.required===true,options:[],rows:null,answer:[],points:0,image:prompt??pending};pending=null;
  function options(value:unknown){const ops=list(obj(value).options);if(!ops.length||ops.length>100)issue(id,'Danh sách lựa chọn thiếu hoặc quá dài.');
   return ops.slice(0,100).map(raw=>{const o=obj(raw),value=text(o.value);if(!value.trim()||value.length>10000)issue(id,'Lựa chọn thiếu nội dung hoặc quá dài.');if(o.isOther||o.goToAction||o.goToSectionId)issue(id,'Lựa chọn Khác hoặc chuyển nhánh chưa được hỗ trợ.');return {text:value,image:image(o.image,id)};});}
  function grading(raw:unknown,one:boolean){const g=obj(raw),values=list(obj(g.correctAnswers).answers).map(v=>text(obj(v).value)),points=g.pointValue;
   if(!Number.isSafeInteger(points)||points<0)issue(id,'Thiếu điểm hợp lệ của câu/dòng.');
   const answer=values.map(v=>question.options.findIndex(o=>o.text===v));
   if(!values.length||(one&&values.length!==1)||new Set(values).size!==values.length||values.some(v=>question.options.filter(o=>o.text===v).length!==1))issue(id,'Đáp án thiếu, không khớp lựa chọn hoặc có nội dung trùng.');
   return {answer:answer.filter(i=>i>=0),points:Number.isSafeInteger(points)&&points>=0?points:0,correct:values.length===1?values[0]:null};}
  if(Object.keys(group).length){
   const columns=obj(obj(group.grid).columns),rows=list(group.questions);question.qtype='grid';question.options=options(columns);
   if(columns.type!=='RADIO'||!rows.length||rows.length>100)issue(id,'Chỉ hỗ trợ bảng chọn một đáp án mỗi dòng.');
   const required=rows.map(r=>obj(r).required===true);question.required=required.some(Boolean);if(required.some(v=>v!==required[0]))issue(id,'Các dòng có cờ bắt buộc khác nhau; cần kiểm tra trước khi nhập.');
   const rowIds=new Set<string>();question.rows=rows.slice(0,100).map(raw=>{const row=obj(raw),rowId=text(row.questionId),title=text(obj(row.rowQuestion).title);if(!rowId||rowIds.has(rowId)||!title.trim())issue(id,'Dòng bảng thiếu nội dung/ID hoặc trùng ID.');rowIds.add(rowId);const grade=grading(row.grading,true);return {sourceId:rowId,text:title,correct:grade.correct,points:grade.points};});
   question.points=question.rows.reduce((n,r)=>n+r.points,0);
  }else if(Object.keys(obj(q.choiceQuestion)).length){const choice=obj(q.choiceQuestion);if(!['RADIO','CHECKBOX','DROP_DOWN'].includes(choice.type))issue(id,'Loại lựa chọn chưa được hỗ trợ.');question.qtype=choice.type==='CHECKBOX'?'cb':'mc';question.options=options(choice);const grade=grading(q.grading,question.qtype==='mc');question.answer=grade.answer;question.points=grade.points;
  }else{issue(id,'Loại câu hỏi chưa được hỗ trợ; câu không bị bỏ qua để phát đề.');continue;}
  result.questions.push(question);result.rawTotal+=question.points;
 }
 if(pending)issue('','Ảnh cuối Form chưa gắn với câu hỏi nào.');
 if(!result.questions.length||!Number.isSafeInteger(result.rawTotal)||result.rawTotal<=0)issue('','Bộ đề phải có câu hỏi và tổng điểm dương hợp lệ.');
 result.media=[...new Set(result.media)];return result;
}
