const clean=(value:string)=>value.normalize('NFC').trim().replace(/\s+/g,' ');
export function parseStudentLine(line:string):{fullName:string;note:string}|null{
 const at=line.indexOf(';'),fullName=clean(at<0?line:line.slice(0,at)),note=clean(at<0?'':line.slice(at+1));return fullName?{fullName,note}:null;
}
export function validClassName(name:string):string|null{return /^[345]\.[A-Za-z0-9-]{1,12}$/.test(name)?null:'Tên lớp dạng 4.1 hoặc 4.G3469, thuộc khối 3, 4, 5.';}
export const noteGroup=(note:string)=>clean(note).split(' ')[0].toLocaleLowerCase('vi');
export function sortStudents<T extends{fullName:string;note:string}>(list:T[]):T[]{
 const collator=new Intl.Collator('vi');return [...list].sort((a,b)=>{
  const x=noteGroup(a.note),y=noteGroup(b.note);if(!x&&y)return 1;if(x&&!y)return -1;
  return collator.compare(x,y)||collator.compare(a.fullName.split(' ').at(-1)!,b.fullName.split(' ').at(-1)!)||collator.compare(a.fullName,b.fullName);
 });
}
