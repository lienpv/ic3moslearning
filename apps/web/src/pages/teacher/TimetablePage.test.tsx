// @vitest-environment jsdom
import React from 'react';
import {afterEach,expect,it,vi} from 'vitest';
import {cleanup,fireEvent,render,screen,waitFor} from '@testing-library/react';
import TimetablePage from './TimetablePage';

const original={name:'Năm học',from:'2026-10-12',cells:{'1':['4.2','','','','','','',''],'2':['','','','','','','',''],'3':['','','','','','','',''],'4':['','','','','','','',''],'5':['','','','','','','','']}};
const classes=[{id:'class-42',name:'4.2',grade:4,note:'',locked:true,students:3}];
function setup(){
 const requests:{path:string;body?:string}[]=[];
 vi.stubGlobal('fetch',vi.fn(async(input:string,init?:RequestInit)=>{
  const path=String(input);requests.push({path,body:init?.body as string|undefined});
  if(path==='/api/teacher/timetable'&&init?.method!=='PUT')return Response.json({versions:[structuredClone(original)]});
  return new Response(null,{status:204});
 }));
 return requests;
}
afterEach(()=>{cleanup();vi.unstubAllGlobals();});

it('copies a version into a local draft, accepts long free-form class names and saves only on demand',async()=>{
 const requests=setup();render(<TimetablePage classes={classes}/>);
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
 const requests=setup();render(<TimetablePage classes={classes}/>);
 await screen.findByRole('button',{name:/Năm học/});
 fireEvent.click(screen.getByRole('button',{name:/Phiên bản mới/}));
 fireEvent.change(screen.getByLabelText('Ngày áp dụng'),{target:{value:'2026-10-12'}});
 fireEvent.click(screen.getByRole('button',{name:'Lưu thời khóa biểu'}));
 expect(await screen.findByRole('alert')).toHaveProperty('textContent','Ngày bắt đầu áp dụng bị trùng.');
 expect(requests.filter(value=>value.path==='/api/teacher/timetable'&&value.body)).toHaveLength(0);
 expect((screen.getByLabelText('Tên phiên bản') as HTMLInputElement).value).toContain('bản sao');
});
