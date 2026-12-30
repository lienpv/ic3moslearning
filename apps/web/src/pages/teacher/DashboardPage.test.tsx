// @vitest-environment jsdom
import React from'react';import{it,expect,vi,afterEach}from'vitest';import{render,screen,fireEvent,cleanup}from'@testing-library/react';import DashboardPage from'./DashboardPage';
const catalog:any={classes:[{id:'a',name:'4.A',grade:4},{id:'b',name:'4.B',grade:4}],topics:[],students:[]};const source={attempts:[],classes:[{id:'a',name:'Lớp A đã tải'}],topics:[]};afterEach(()=>{cleanup();vi.unstubAllGlobals();});
it('clears previous class data when the next request fails',async()=>{let failed=false;vi.stubGlobal('fetch',vi.fn(async()=>failed?Response.json({error:'Lỗi thử'},{status:500}):Response.json(source)));render(<DashboardPage catalog={catalog}/>);await screen.findByText('Lớp A đã tải');failed=true;fireEvent.change(screen.getByLabelText('Lớp dashboard'),{target:{value:'b'}});await screen.findByRole('alert');expect(screen.queryByText('Lớp A đã tải')).toBeNull();});
it('handles a cleared date without rendering invalid-date data or requesting it',async()=>{const fetch=vi.fn(async()=>Response.json(source));vi.stubGlobal('fetch',fetch);render(<DashboardPage catalog={catalog}/>);await screen.findByText('Lớp A đã tải');const calls=fetch.mock.calls.length;expect(()=>fireEvent.change(screen.getByLabelText('Ngày dashboard'),{target:{value:''}})).not.toThrow();expect(screen.queryByText('Lớp A đã tải')).toBeNull();expect(fetch.mock.calls.length).toBe(calls);});

it('auto-selects the currently scheduled class on DashboardPage',async()=>{
 vi.useFakeTimers({shouldAdvanceTime:true});
 vi.setSystemTime(new Date('2026-10-12T00:45:00Z')); // Monday 07:45 UTC+7
 try{
  vi.stubGlobal('fetch',vi.fn(async(path:string)=>{
   if(path==='/api/teacher/timetable')return Response.json({versions:[{name:'HK1',from:'2026-09-01',cells:{'1':['4.B','','','','','','',''],'2':[],'3':[],'4':[],'5':[]}}]});
   if(path==='/api/teacher/period-times')return Response.json({times:['07h30-08h05','','','','','','','']});
   return Response.json(source);
  }));
  const {waitFor}=await import('@testing-library/react');
  render(<DashboardPage catalog={catalog}/>);
  await waitFor(()=>expect((screen.getByLabelText('Lớp dashboard') as HTMLSelectElement).value).toBe('b'));
  expect(screen.getByText('Theo TKB')).toBeTruthy();
 }finally{
  vi.useRealTimers();
 }
});
