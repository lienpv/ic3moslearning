// @vitest-environment jsdom
import React from 'react';
import {afterEach,expect,it,vi} from 'vitest';
import {cleanup,fireEvent,render,screen,waitFor} from '@testing-library/react';
import PeriodTimesPage from './PeriodTimesPage';

afterEach(()=>{cleanup();vi.unstubAllGlobals();});
it('edits and saves exactly eight times only after clicking save',async()=>{
 const requests:{path:string;body?:string}[]=[];
 vi.stubGlobal('fetch',vi.fn(async(input:string,init?:RequestInit)=>{
  const path=String(input);requests.push({path,body:init?.body as string|undefined});
  if(path==='/api/teacher/period-times'&&init?.method!=='PUT')return Response.json({times:['07h30-08h05','','','','','','','']});
  return new Response(null,{status:204});
 }));
 render(<PeriodTimesPage/>);
 await screen.findByLabelText('Giờ S1');
 expect(screen.getAllByRole('textbox')).toHaveLength(8);
 fireEvent.change(screen.getByLabelText('Giờ S2'),{target:{value:'08h10-08h45'}});
 expect(requests.filter(value=>value.path==='/api/teacher/period-times'&&value.body)).toHaveLength(0);
 fireEvent.click(screen.getByRole('button',{name:'Lưu giờ vào–ra'}));
 await waitFor(()=>expect(requests.some(value=>value.path==='/api/teacher/period-times'&&value.body)).toBe(true));
 expect(JSON.parse(requests.find(value=>value.path==='/api/teacher/period-times'&&value.body)!.body!)).toEqual({times:['07h30-08h05','08h10-08h45','','','','','','']});
});
