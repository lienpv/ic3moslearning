// @vitest-environment jsdom
import React from 'react';
import {afterEach,it,expect,vi} from 'vitest';
import {render,screen,fireEvent,cleanup,waitFor} from '@testing-library/react';
import writeExcel from 'write-excel-file/browser';
import {teachingGrid} from '../../../../../packages/shared/src/stats';
import {buildTeachingExcelSheet} from '../../lib/exportTeachingExcel';
import StatsPage from './StatsPage';

vi.mock('write-excel-file/browser',()=>({
 default:vi.fn(()=>({toBlob:async()=>new Blob(['xlsx'])})),
}));

const catalog={classes:[{id:'c1',name:'4.1',grade:4,note:'',locked:false,students:1}],students:[],topics:[]};

afterEach(()=>{
 cleanup();
 vi.restoreAllMocks();
 vi.unstubAllGlobals();
 vi.clearAllMocks();
});

it('renders the horizontal weekly matrix, does not refetch on assumption toggle, and keeps totals/trends',async()=>{
 const fetch=vi.fn(async(input:string|URL|Request)=>{
  const url=typeof input==='string'?input:input instanceof URL?input.pathname:input.url;
  if(url.includes('/teaching/source'))return Response.json({month:'2026-12',today:'2026-12-17',sessions:[{day:'2026-12-17',className:'4.1',slot:'S1',periods:2,makeUp:true}],versions:[],assume:false});
  if(url.includes('/headcount/source'))return Response.json({month:'2026-12',classes:[{id:'c1',name:'4.1',students:[{periods:[{from:'2026-12-01',off:null}]},{periods:[{from:'2026-11-01',off:'2026-12-05'}]}]}],notes:{c1:'Ghi chú tháng'}});
  return new Response(null,{status:204});
 });
 vi.stubGlobal('fetch',fetch);
 render(<StatsPage catalog={catalog}/>);

 expect(await screen.findByText('Tháng 12/2026 — Tổng 2 tiết')).toBeTruthy();
 expect(screen.getByText('Tiết 1')).toBeTruthy();
 expect(screen.getByText('Tiết 8')).toBeTruthy();
 expect(screen.getByText('Tuần 1')).toBeTruthy();
 expect(screen.getAllByText('T5').length).toBeGreaterThan(0);
 expect(screen.getByText('17/12/2026')).toBeTruthy();
 expect(screen.getAllByText('Bù').length).toBe(2);
 expect(screen.getByText('Số tiết (Ngày)')).toBeTruthy();
 expect(screen.getByText('Số tiết (Tuần)')).toBeTruthy();
 expect(screen.getByText('Số tiết (Tháng)')).toBeTruthy();
 expect(screen.getByLabelText('Ghi chú 4.1')).toHaveProperty('value','Ghi chú tháng');

 const before=fetch.mock.calls.length;
 fireEvent.click(screen.getByLabelText('Giả định cho cả tháng'));
 await waitFor(()=>expect(screen.getByText('Tháng 12/2026 — Tổng 2 tiết')).toBeTruthy());
 expect(fetch.mock.calls.length).toBe(before);
 expect(document.querySelector('[data-trend]')).toBeTruthy();
});

it('does not keep the previous month printable or exportable while a new month is loading',async()=>{
 let pending=false;
 vi.stubGlobal('fetch',vi.fn(async(path:string)=>{
  if(pending)return new Promise<Response>(()=>{});
  return Response.json(path.includes('/teaching/')
   ?{month:'2026-12',today:'2026-12-17',sessions:[],versions:[],assume:false}
   :{month:'2026-12',classes:[],notes:{}});
 }));
 render(<StatsPage catalog={catalog}/>);
 await screen.findByText('Tháng 12/2026 — Tổng 0 tiết');
 pending=true;
 fireEvent.change(screen.getByLabelText('Tháng thống kê'),{target:{value:'2027-01'}});
 expect(screen.queryByText('Tháng 12/2026 — Tổng 0 tiết')).toBeNull();
 expect((screen.getByRole('button',{name:'Xuất PDF'}) as HTMLButtonElement).disabled).toBe(true);
 expect((screen.getByRole('button',{name:'Xuất Excel'}) as HTMLButtonElement).disabled).toBe(true);
});

it('exports formatted teaching matrix Excel workbook and keeps row lengths aligned',async()=>{
 const grid=teachingGrid({
  month:'2026-12',
  today:'2026-12-17',
  assume:false,
  versions:[],
  sessions:[{day:'2026-12-17',className:'4.1',slot:'S1',periods:2,makeUp:true}],
 });
 const sheet=buildTeachingExcelSheet('2026-12',grid);
 const totalDays=grid.weeks.reduce((sum,week)=>sum+week.days.length,0);
 expect(sheet.data).toHaveLength(14); // title + 2 header + 8 slots + 3 summary rows
 for(const row of sheet.data){
  expect(row).toHaveLength(1+totalDays);
 }
 expect((sheet.data[1][0] as any).rowSpan).toBe(2);
 expect(sheet.data[2][0]).toBeNull();

 const createUrl=vi.fn(()=>'blob:mock');
 const revokeUrl=vi.fn();
 vi.stubGlobal('URL',Object.assign(URL,{createObjectURL:createUrl,revokeObjectURL:revokeUrl}));
 vi.spyOn(HTMLAnchorElement.prototype,'click').mockImplementation(()=>{});
 vi.stubGlobal('fetch',vi.fn(async()=>Response.json({
  month:'2026-12',today:'2026-12-17',sessions:[{day:'2026-12-17',className:'4.1',slot:'S1',periods:2,makeUp:true}],versions:[],assume:false,
 })));

 render(<StatsPage catalog={catalog} view="teaching"/>);
 await screen.findByText('Tháng 12/2026 — Tổng 2 tiết');
 fireEvent.click(screen.getByRole('button',{name:'Xuất Excel'}));
 await waitFor(()=>expect(writeExcel).toHaveBeenCalledTimes(1));
});
