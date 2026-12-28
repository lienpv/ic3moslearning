// @vitest-environment jsdom
import React from 'react';
import {afterEach,expect,it,vi} from 'vitest';
import {cleanup,fireEvent,render,screen,waitFor} from '@testing-library/react';
import readExcel from 'read-excel-file/browser';
import {buildTimetableExcelSheet,parseTimetableSheet} from '../../lib/timetableExcel';
import TimetablePage from './TimetablePage';

vi.mock('read-excel-file/browser',()=>({
 default:vi.fn(),
}));

const original={
 name:'Năm học',
 from:'2026-10-12',
 cells:{
  '1':['4.2','','','','','','',''],
  '2':['','','','','','','',''],
  '3':['','','','','','','',''],
  '4':['','','','','','','',''],
  '5':['','','','','','','',''],
 },
};
const classes=[{id:'class-42',name:'4.2',grade:4,note:'',locked:true,students:3}];

function setup(versions=[structuredClone(original)]){
 const requests:{path:string;body?:string}[]=[];
 vi.stubGlobal('fetch',vi.fn(async(input:string,init?:RequestInit)=>{
  const path=String(input);
  requests.push({path,body:init?.body as string|undefined});
  if(path==='/api/teacher/timetable'&&init?.method!=='PUT')return Response.json({versions});
  return new Response(null,{status:204});
 }));
 return requests;
}

afterEach(()=>{
 cleanup();
 vi.unstubAllGlobals();
 vi.clearAllMocks();
});

it('copies a version into a local draft, accepts long free-form class names and saves only on demand',async()=>{
 const requests=setup();
 render(<TimetablePage classes={classes}/>);
 await screen.findByRole('button',{name:/Năm học/});
 fireEvent.click(screen.getByRole('button',{name:/Phiên bản mới/}));
 expect((screen.getByLabelText('Ngày áp dụng') as HTMLInputElement).value).toBe('2026-10-13');
 expect((screen.getByLabelText('1 S1 lớp') as HTMLInputElement).value).toBe('4.2');
 expect(requests.filter(value=>value.path==='/api/teacher/timetable'&&value.body)).toHaveLength(0);
 fireEvent.change(screen.getByLabelText('1 S1 lớp'),{target:{value:'4.G3469'}});
 fireEvent.click(screen.getByRole('button',{name:'Lưu thời khóa biểu'}));
 await waitFor(()=>expect(requests.some(value=>value.path==='/api/teacher/timetable'&&value.body)).toBe(true));
 const saved=JSON.parse(requests.find(value=>value.path==='/api/teacher/timetable'&&value.body)!.body!);
 expect(saved.versions[1]).toMatchObject({from:'2026-10-13',cells:{'1':['4.G3469','','','','','','','']}});
});

it('rejects duplicate effective dates locally and keeps the draft intact',async()=>{
 const requests=setup();
 render(<TimetablePage classes={classes}/>);
 await screen.findByRole('button',{name:/Năm học/});
 fireEvent.click(screen.getByRole('button',{name:/Phiên bản mới/}));
 fireEvent.change(screen.getByLabelText('Ngày áp dụng'),{target:{value:'2026-10-12'}});
 fireEvent.click(screen.getByRole('button',{name:'Lưu thời khóa biểu'}));
 expect(await screen.findByRole('alert')).toHaveProperty('textContent','Ngày bắt đầu áp dụng bị trùng.');
 expect(requests.filter(value=>value.path==='/api/teacher/timetable'&&value.body)).toHaveLength(0);
 expect((screen.getByLabelText('Tên phiên bản') as HTMLInputElement).value).toContain('bản sao');
});

it('auto-selects active version and shows past/active/upcoming status badges',async()=>{
 const versions=[
  {...structuredClone(original),name:'Đợt 1 đầu năm',from:'2025-09-01'},
  {...structuredClone(original),name:'Đợt 2 học kì 1',from:'2026-09-01'},
  {...structuredClone(original),name:'Đợt 3 học kì 2',from:'2029-01-15'},
 ];
 setup(versions);
 render(<TimetablePage classes={classes}/>);
 await screen.findByText('Đang áp dụng');
 expect(screen.getByText('Đã qua')).toBeTruthy();
 expect(screen.getByText('Sắp áp dụng')).toBeTruthy();
 expect((screen.getByLabelText('Tên phiên bản') as HTMLInputElement).value).toBe('Đợt 2 học kì 1');
 expect(screen.getAllByText('1 tiết/tuần').length).toBe(3);
});

it('supports direct Excel TSV copy-paste across multiple rows and columns',async()=>{
 setup();
 render(<TimetablePage classes={classes}/>);
 const cell=await screen.findByLabelText('1 S1 lớp');
 fireEvent.paste(cell,{
  clipboardData:{getData:()=>'5.1\t4.11\n5.2\t4.12\n'},
 });
 expect((screen.getByLabelText('1 S1 lớp') as HTMLInputElement).value).toBe('5.1');
 expect((screen.getByLabelText('2 S1 lớp') as HTMLInputElement).value).toBe('4.11');
 expect((screen.getByLabelText('1 S2 lớp') as HTMLInputElement).value).toBe('5.2');
 expect((screen.getByLabelText('2 S2 lớp') as HTMLInputElement).value).toBe('4.12');
});

it('round-trips Excel sheet data while preserving 5.10 as text format',()=>{
 const version={
  name:'Mẫu',
  from:'2026-10-12',
  cells:{
   '1':['','','','4.8','4.8','5.6','5.8','5.8'],
   '2':['5.1','5.1','5.2','5.2','4.2','4.7','4.7','4.2'],
   '3':['4.11','4.11','4.12','4.12','4.6','4.10','4.10','4.6'],
   '4':['5.7','5.7','5.5','5.5','5.10','5.3','5.3','5.10'],
   '5':['5.11','5.11','5.12','5.6','5.12','4.G3469','4.G3469',''],
  },
 };
 const sheet=buildTimetableExcelSheet(version);
 expect(sheet.data).toHaveLength(9);
 expect((sheet.data[5][4] as any)).toMatchObject({type:String,format:'@',value:'5.10'});

 const rawRows=sheet.data.map(row=>row.map(cell=>(cell&&typeof cell==='object'&&'value' in cell)?cell.value:cell));
 const parsed=parseTimetableSheet(rawRows);
 expect('cells' in parsed).toBe(true);
 if('cells' in parsed){
  expect(parsed.cells).toEqual(version.cells);
  expect(parsed.filledCount).toBe(36);
 }
});

it('imports an xlsx file into the current draft without auto-saving',async()=>{
 const requests=setup();
 vi.mocked(readExcel).mockResolvedValueOnce([
  {
   sheet:'Thoi khoa bieu',
   data:[
    ['Tiết','Thứ Hai','Thứ Ba','Thứ Tư','Thứ Năm','Thứ Sáu'],
    ['S1','','5.1','4.11','5.7','5.11'],
    ['S2','','5.1','4.11','5.7','5.11'],
    ['C3','5.8','4.2','4.6','5.10',''],
   ],
  },
 ] as any);

 render(<TimetablePage classes={classes}/>);
 await screen.findByLabelText('1 S1 lớp');
 const input=screen.getByLabelText('Nhập file Excel thời khóa biểu');
 const file=new File(['xlsx'],'tkb.xlsx',{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'});
 fireEvent.change(input,{target:{files:[file]}});

 await screen.findByText(/Đã nhập 12 tiết từ file Excel/);
 expect((screen.getByLabelText('2 S1 lớp') as HTMLInputElement).value).toBe('5.1');
 expect((screen.getByLabelText('4 C3 lớp') as HTMLInputElement).value).toBe('5.10');
 expect(requests.filter(value=>value.path==='/api/teacher/timetable'&&value.body)).toHaveLength(0);
});
