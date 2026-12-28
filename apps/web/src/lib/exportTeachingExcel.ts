import type {CellObject,Row,SheetData} from 'write-excel-file/browser';
import type {HeadcountReport,TeachingGrid} from '../../../../packages/shared/src/stats';
import {SLOTS} from '../../../../packages/shared/src/roster';

const WEEKDAYS_VN=['CN','T2','T3','T4','T5','T6','T7'] as const;

export function weekdayVN(date:string):string{
 if(!/^\d{4}-\d{2}-\d{2}$/.test(date))return '';
 return WEEKDAYS_VN[new Date(date+'T00:00:00Z').getUTCDay()]||'';
}

export function formatDateVN(date:string):string{
 const match=/^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
 return match?`${match[3]}/${match[2]}/${match[1]}`:date;
}

export function formatMonthVN(month:string):string{
 const match=/^(\d{4})-(\d{2})$/.exec(month);
 return match?`${match[2]}/${match[1]}`:month;
}

const BORDER:Pick<CellObject,'borderStyle'|'borderColor'>={
 borderStyle:'thin',
 borderColor:'#cbd5e1',
};

function nulls(count:number):null[]{
 return Array.from({length:Math.max(0,count)},()=>null);
}

export function buildTeachingExcelSheet(month:string,teaching:TeachingGrid){
 const allDays=teaching.weeks.flatMap(week=>week.days);
 const totalDays=allDays.length;
 const monthLabel=formatMonthVN(month);

 const titleRow:Row=[
  {
   type:String,
   value:`Tháng ${monthLabel} — Tổng ${teaching.monthTotal} tiết`,
   fontWeight:'bold',
   fontSize:13,
   align:'center',
   alignVertical:'center',
   height:26,
   columnSpan:1+totalDays,
  },
  ...nulls(totalDays),
 ];

 const weekRow:Row=[
  {
   type:String,
   value:'Tiết',
   fontWeight:'bold',
   align:'center',
   alignVertical:'center',
   backgroundColor:'#f1f5f9',
   rowSpan:2,
   ...BORDER,
  },
 ];
 teaching.weeks.forEach((week,index)=>{
  if(!week.days.length)return;
  weekRow.push({
   type:String,
   value:`Tuần ${index+1}`,
   fontWeight:'bold',
   align:'center',
   alignVertical:'center',
   backgroundColor:'#f1f5f9',
   columnSpan:week.days.length,
   ...BORDER,
  });
  weekRow.push(...nulls(week.days.length-1));
 });

 const dayRow:Row=[null];
 allDays.forEach(day=>{
  dayRow.push({
   type:String,
   value:`${weekdayVN(day.date)}\n${formatDateVN(day.date)}`,
   fontWeight:'bold',
   fontSize:10,
   align:'center',
   alignVertical:'center',
   wrap:true,
   backgroundColor:'#f8fafc',
   height:30,
   ...BORDER,
  });
 });

 const slotRows:Row[]=SLOTS.map((_,slotIndex)=>{
  const row:Row=[
   {
    type:String,
    value:`Tiết ${slotIndex+1}`,
    fontWeight:'bold',
    align:'left',
    alignVertical:'center',
    backgroundColor:'#f8fafc',
    ...BORDER,
   },
  ];
  allDays.forEach(day=>{
   const cell=day.cells[slotIndex];
   row.push({
    type:String,
    value:cell?(cell.makeUp?`${cell.className} (Bù)`:cell.className):'',
    align:'center',
    alignVertical:'center',
    backgroundColor:cell?.makeUp?'#fef3c7':undefined,
    ...BORDER,
   });
  });
  return row;
 });

 const dayTotalRow:Row=[
  {
   type:String,
   value:'Số tiết (Ngày)',
   fontWeight:'bold',
   align:'left',
   alignVertical:'center',
   backgroundColor:'#e8f0fb',
   ...BORDER,
  },
  ...allDays.map(day=>(
   day.total>0
    ?{type:Number,value:day.total,fontWeight:'bold' as const,align:'center' as const,alignVertical:'center' as const,backgroundColor:'#eef4fc',...BORDER}
    :{type:String,value:'',align:'center' as const,alignVertical:'center' as const,backgroundColor:'#eef4fc',...BORDER}
  )),
 ];

 const weekTotalRow:Row=[
  {
   type:String,
   value:'Số tiết (Tuần)',
   fontWeight:'bold',
   align:'left',
   alignVertical:'center',
   backgroundColor:'#e8f0fb',
   ...BORDER,
  },
 ];
 teaching.weeks.forEach(week=>{
  if(!week.days.length)return;
  if(week.total>0){
   weekTotalRow.push({
    type:Number,
    value:week.total,
    fontWeight:'bold',
    align:'center',
    alignVertical:'center',
    backgroundColor:'#f3f7fd',
    columnSpan:week.days.length,
    ...BORDER,
   });
  }else{
   weekTotalRow.push({
    type:String,
    value:'',
    align:'center',
    alignVertical:'center',
    backgroundColor:'#f3f7fd',
    columnSpan:week.days.length,
    ...BORDER,
   });
  }
  weekTotalRow.push(...nulls(week.days.length-1));
 });

 const monthSpan=Math.max(1,totalDays);
 const monthTotalRow:Row=[
  {
   type:String,
   value:'Số tiết (Tháng)',
   fontWeight:'bold',
   align:'left',
   alignVertical:'center',
   backgroundColor:'#e8f0fb',
   ...BORDER,
  },
  {
   type:Number,
   value:teaching.monthTotal,
   fontWeight:'bold',
   align:'center',
   alignVertical:'center',
   backgroundColor:'#e8f0fb',
   columnSpan:monthSpan,
   ...BORDER,
  },
  ...nulls(monthSpan-1),
 ];

 const data:SheetData=[
  titleRow,
  weekRow,
  dayRow,
  ...slotRows,
  dayTotalRow,
  weekTotalRow,
  monthTotalRow,
 ];

 return {
  sheet:`So tiet day ${monthLabel.replace('/','-')}`,
  data,
  columns:[{width:18},...allDays.map(()=>({width:13}))],
 };
}

export function buildHeadcountExcelSheet(month:string,headcount:HeadcountReport){
 const monthLabel=formatMonthVN(month);
 const header:Row=['Lớp','Đầu tháng','Cuối tháng','Biến động','Chi tiết','Ghi chú'].map(value=>({
  type:String,
  value,
  fontWeight:'bold' as const,
  align:'center' as const,
  backgroundColor:'#f1f5f9',
  ...BORDER,
 }));

 const rows:Row[]=headcount.rows.map(row=>[
  {type:String,value:row.className,fontWeight:'bold',align:'left',...BORDER},
  {type:Number,value:row.initial,align:'center',...BORDER},
  {type:Number,value:row.current,align:'center',...BORDER},
  {type:Number,value:row.delta,align:'center',...BORDER},
  {type:String,value:row.reasons.join(' · '),align:'left',wrap:true,...BORDER},
  {type:String,value:row.note,align:'left',wrap:true,...BORDER},
 ]);

 const totalRow:Row=[
  {type:String,value:'Tổng',fontWeight:'bold',align:'left',backgroundColor:'#e8f0fb',...BORDER},
  {type:Number,value:headcount.total.initial,fontWeight:'bold',align:'center',backgroundColor:'#e8f0fb',...BORDER},
  {type:Number,value:headcount.total.current,fontWeight:'bold',align:'center',backgroundColor:'#e8f0fb',...BORDER},
  {type:Number,value:headcount.total.delta,fontWeight:'bold',align:'center',backgroundColor:'#e8f0fb',...BORDER},
  {type:String,value:'',backgroundColor:'#e8f0fb',...BORDER},
  {type:String,value:'',backgroundColor:'#e8f0fb',...BORDER},
 ];

 return {
  sheet:`Si so ${monthLabel.replace('/','-')}`,
  data:[header,...rows,totalRow] as SheetData,
  columns:[{width:16},{width:13},{width:13},{width:13},{width:36},{width:32}],
 };
}

function downloadBlob(blob:Blob,fileName:string){
 const url=URL.createObjectURL(blob);
 const link=document.createElement('a');
 link.href=url;
 link.download=fileName;
 link.click();
 setTimeout(()=>URL.revokeObjectURL(url),1000);
}

export async function exportStatsExcel(input:{
 month:string;
 teaching?:TeachingGrid|null;
 headcount?:HeadcountReport|null;
 view?:'teaching'|'headcount';
}):Promise<void>{
 const {default:write}=await import('write-excel-file/browser');
 if(input.view==='teaching'&&input.teaching){
  const sheet=buildTeachingExcelSheet(input.month,input.teaching);
  const blob=await write(sheet.data,{sheet:sheet.sheet,columns:sheet.columns}).toBlob();
  downloadBlob(blob,`Thong_ke_so_tiet_day_${input.month}.xlsx`);
  return;
 }
 if(input.view==='headcount'&&input.headcount){
  const sheet=buildHeadcountExcelSheet(input.month,input.headcount);
  const blob=await write(sheet.data,{sheet:sheet.sheet,columns:sheet.columns}).toBlob();
  downloadBlob(blob,`Thong_ke_hoc_sinh_${input.month}.xlsx`);
  return;
 }
 const sheets=[];
 if(input.teaching)sheets.push(buildTeachingExcelSheet(input.month,input.teaching));
 if(input.headcount)sheets.push(buildHeadcountExcelSheet(input.month,input.headcount));
 if(!sheets.length)return;
 const blob=await write(sheets).toBlob();
 downloadBlob(blob,`Thong_ke_${input.month}.xlsx`);
}
