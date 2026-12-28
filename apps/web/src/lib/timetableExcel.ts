import type {CellObject,Row,SheetData} from 'write-excel-file/browser';
import {SLOTS} from '../../../../packages/shared/src/roster';
import type {TimetableVersion} from '../../../../packages/shared/src/timetable';

export const TIMETABLE_DAYS=[
 ['1','Thứ Hai'],
 ['2','Thứ Ba'],
 ['3','Thứ Tư'],
 ['4','Thứ Năm'],
 ['5','Thứ Sáu'],
] as const;

export function blankTimetableCells():TimetableVersion['cells']{
 return {
  '1':Array(8).fill(''),
  '2':Array(8).fill(''),
  '3':Array(8).fill(''),
  '4':Array(8).fill(''),
  '5':Array(8).fill(''),
 };
}

export function applyGridPaste(
 cells:TimetableVersion['cells'],
 startDayIndex:number,
 startSlotIndex:number,
 text:string,
):TimetableVersion['cells']{
 const next:TimetableVersion['cells']={
  '1':[...(cells['1']||Array(8).fill(''))],
  '2':[...(cells['2']||Array(8).fill(''))],
  '3':[...(cells['3']||Array(8).fill(''))],
  '4':[...(cells['4']||Array(8).fill(''))],
  '5':[...(cells['5']||Array(8).fill(''))],
 };
 const rawLines=text.split(/\r?\n/);
 if(rawLines.length>1&&rawLines[rawLines.length-1]==='')rawLines.pop();
 for(let rowOffset=0;rowOffset<rawLines.length;rowOffset++){
  const slotIndex=startSlotIndex+rowOffset;
  if(slotIndex<0||slotIndex>=SLOTS.length)break;
  const values=rawLines[rowOffset].split('\t');
  for(let colOffset=0;colOffset<values.length;colOffset++){
   const dayIndex=startDayIndex+colOffset;
   if(dayIndex<0||dayIndex>=TIMETABLE_DAYS.length)break;
   const dayKey=TIMETABLE_DAYS[dayIndex][0];
   next[dayKey][slotIndex]=values[colOffset].trim().slice(0,120);
  }
 }
 return next;
}

function normalizeLabel(raw:unknown):string{
 return String(raw??'')
  .trim()
  .toLocaleLowerCase('vi')
  .replace(/\s+/g,' ');
}

const DAY_ALIASES:Record<'1'|'2'|'3'|'4'|'5',string[]>={
 '1':['thứ hai','thu hai','thứ 2','thu 2','t2'],
 '2':['thứ ba','thu ba','thứ 3','thu 3','t3'],
 '3':['thứ tư','thu tu','thứ 4','thu 4','t4'],
 '4':['thứ năm','thu nam','thứ 5','thu 5','t5'],
 '5':['thứ sáu','thu sau','thứ 6','thu 6','t6'],
};

function matchDayKey(label:string):'1'|'2'|'3'|'4'|'5'|null{
 for(const [key,aliases] of Object.entries(DAY_ALIASES) as ['1'|'2'|'3'|'4'|'5',string[]][]){
  if(aliases.includes(label))return key;
 }
 return null;
}

function matchSlotIndex(label:string):number{
 const upper=label.toUpperCase().replace(/\s+/g,'');
 const direct=SLOTS.indexOf(upper as (typeof SLOTS)[number]);
 if(direct>=0)return direct;
 const numMatch=/^(?:tiết|tiet)?\s*([1-8])$/i.exec(label);
 if(numMatch)return Number(numMatch[1])-1;
 return -1;
}

const PARSE_ERROR='Không nhận diện được bảng thời khóa biểu trong file Excel (cần cột Tiết, Thứ Hai – Thứ Sáu và các dòng S1–C3).';

export function parseTimetableSheet(rows:unknown[][]):{cells:TimetableVersion['cells'];filledCount:number}|{error:string}{
 let headerRow=-1;
 let dayCols:Partial<Record<'1'|'2'|'3'|'4'|'5',number>>={};
 let slotCol=-1;

 for(let r=0;r<Math.min(rows.length,20);r++){
  const row=rows[r]||[];
  const foundDays:Partial<Record<'1'|'2'|'3'|'4'|'5',number>>={};
  let foundSlot=-1;
  for(let c=0;c<row.length;c++){
   const label=normalizeLabel(row[c]);
   if(!label)continue;
   if(label==='tiết'||label==='tiet')foundSlot=c;
   const dayKey=matchDayKey(label);
   if(dayKey&&foundDays[dayKey]===undefined)foundDays[dayKey]=c;
  }
  const dayCount=Object.keys(foundDays).length;
  if(dayCount>=3){
   headerRow=r;
   dayCols=foundDays;
   if(foundSlot>=0){
    slotCol=foundSlot;
   }else{
    const minDayCol=Math.min(...Object.values(foundDays) as number[]);
    slotCol=minDayCol>0?minDayCol-1:-1;
   }
   break;
  }
 }

 if(headerRow<0||slotCol<0)return {error:PARSE_ERROR};

 const cells=blankTimetableCells();
 let matchedSlots=0;
 let filledCount=0;

 for(let r=headerRow+1;r<rows.length;r++){
  const row=rows[r]||[];
  const slotIndex=matchSlotIndex(normalizeLabel(row[slotCol]));
  if(slotIndex<0)continue;
  matchedSlots++;
  for(const [dayKey,col] of Object.entries(dayCols) as ['1'|'2'|'3'|'4'|'5',number][]){
   const raw=row[col];
   const value=raw==null?'':String(raw).trim().slice(0,120);
   cells[dayKey][slotIndex]=value;
   if(value)filledCount++;
  }
 }

 if(matchedSlots===0)return {error:PARSE_ERROR};
 return {cells,filledCount};
}

export function parseTimetableWorkbook(sheets:{sheet:string;data:unknown[][]}[]):{cells:TimetableVersion['cells'];filledCount:number}|{error:string}{
 let firstError=PARSE_ERROR;
 for(const item of sheets){
  const result=parseTimetableSheet(item.data||[]);
  if('cells' in result)return result;
  firstError=result.error;
 }
 return {error:firstError};
}

const EXCEL_BORDER:Pick<CellObject,'borderStyle'|'borderColor'>={
 borderStyle:'thin',
 borderColor:'#334155',
};

export function buildTimetableExcelSheet(version:TimetableVersion|null){
 const headerRow:Row=[
  {
   type:String,
   value:'Tiết',
   fontWeight:'bold',
   align:'center',
   alignVertical:'center',
   backgroundColor:'#eeeeee',
   height:28,
   ...EXCEL_BORDER,
  },
  ...TIMETABLE_DAYS.map(([,label])=>({
   type:String,
   value:label,
   fontWeight:'bold' as const,
   align:'center' as const,
   alignVertical:'center' as const,
   backgroundColor:'#eeeeee',
   height:28,
   ...EXCEL_BORDER,
  })),
 ];

 const bodyRows:Row[]=SLOTS.map((slot,slotIndex)=>[
  {
   type:String,
   value:slot,
   fontWeight:'bold',
   align:'center',
   alignVertical:'center',
   height:24,
   ...EXCEL_BORDER,
  },
  ...TIMETABLE_DAYS.map(([day])=>({
   type:String,
   format:'@',
   value:version?.cells[day]?.[slotIndex]||'',
   align:'center' as const,
   alignVertical:'center' as const,
   height:24,
   ...EXCEL_BORDER,
  })),
 ]);

 return {
  sheet:'Thoi khoa bieu',
  data:[headerRow,...bodyRows] as SheetData,
  columns:[{width:10},{width:16},{width:16},{width:16},{width:16},{width:16}],
 };
}

export async function exportTimetableExcel(version:TimetableVersion|null):Promise<void>{
 const {default:write}=await import('write-excel-file/browser');
 const sheet=buildTimetableExcelSheet(version);
 const blob=await write(sheet.data,{sheet:sheet.sheet,columns:sheet.columns}).toBlob();
 const url=URL.createObjectURL(blob);
 const link=document.createElement('a');
 link.href=url;
 link.download=`Thoi_khoa_bieu_${version?.from||'mau'}.xlsx`;
 link.click();
 setTimeout(()=>URL.revokeObjectURL(url),1000);
}

export async function importTimetableExcelFile(file:File):Promise<{cells:TimetableVersion['cells'];filledCount:number}|{error:string}>{
 if(!/\.xlsx$/i.test(file.name)||file.size>2*1024*1024){
  return {error:'Chọn file .xlsx tối đa 2 MB theo mẫu thời khóa biểu.'};
 }
 const {default:read}=await import('read-excel-file/browser');
 const workbook=await read(file);
 return parseTimetableWorkbook(workbook);
}
