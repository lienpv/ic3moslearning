const clean=(value:string)=>value.normalize('NFC').trim().replace(/\s+/g,' ');

export function parseBirthDate(value:unknown):string|null{
 if(value instanceof Date&&Number.isFinite(value.getTime())){
  const iso=value.toISOString().slice(0,10);
  const year=Number(iso.slice(0,4));
  return year>=1990&&year<=2100?iso:null;
 }
 if(typeof value!=='string')return null;
 const trimmed=value.trim();
 if(!trimmed)return null;
 let year=0,month=0,day=0;
 const isoMatch=/^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
 const vnMatch=/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/.exec(trimmed);
 if(isoMatch){
  year=Number(isoMatch[1]);month=Number(isoMatch[2]);day=Number(isoMatch[3]);
 }else if(vnMatch){
  day=Number(vnMatch[1]);month=Number(vnMatch[2]);year=Number(vnMatch[3]);
 }else{
  return null;
 }
 if(year<1990||year>2100||month<1||month>12||day<1||day>31)return null;
 const date=new Date(Date.UTC(year,month-1,day));
 if(date.getUTCFullYear()!==year||date.getUTCMonth()!==month-1||date.getUTCDate()!==day)return null;
 return `${String(year).padStart(4,'0')}-${String(month).padStart(2,'0')}-${String(day).padStart(2,'0')}`;
}

export function formatBirthDateVN(iso:string|null|undefined):string{
 if(!iso)return '—';
 const m=/^(\d{4})-(\d{2})-(\d{2})/.exec(iso.trim());
 return m?`${m[3]}/${m[2]}/${m[1]}`:'—';
}

export function parseStudentLine(line:string):{fullName:string;note:string;birthDate?:string}|null{
 const at=line.indexOf(';'),fullName=clean(at<0?line:line.slice(0,at));
 if(!fullName)return null;
 if(at<0)return {fullName,note:''};
 const rest=line.slice(at+1);
 const second=rest.indexOf(';');
 const candidate=clean(second<0?rest:rest.slice(0,second));
 const birthDate=parseBirthDate(candidate);
 if(birthDate){
  return {fullName,birthDate,note:clean(second<0?'':rest.slice(second+1))};
 }
 return {fullName,note:clean(rest)};
}

export function validClassName(name:string):string|null{return /^[345]\.[A-Za-z0-9-]{1,12}$/.test(name)?null:'Tên lớp dạng 4.1 hoặc 4.G3469, thuộc khối 3, 4, 5.';}
export const noteGroup=(note:string)=>clean(note).split(' ')[0].toLocaleLowerCase('vi');
export function sortStudents<T extends{fullName:string;note:string}>(list:T[]):T[]{
 const collator=new Intl.Collator('vi');return [...list].sort((a,b)=>{
  const x=noteGroup(a.note),y=noteGroup(b.note);if(!x&&y)return 1;if(x&&!y)return -1;
  return collator.compare(x,y)||collator.compare(a.fullName.split(' ').at(-1)!,b.fullName.split(' ').at(-1)!)||collator.compare(a.fullName,b.fullName);
 });
}
