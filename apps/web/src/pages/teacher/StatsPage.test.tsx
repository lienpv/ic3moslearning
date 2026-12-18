// @vitest-environment jsdom
import React from 'react';
import {afterEach,it,expect,vi} from 'vitest';
import {render,screen,fireEvent,cleanup,waitFor} from '@testing-library/react';
import StatsPage from './StatsPage';
const catalog={classes:[{id:'c1',name:'4.1',grade:4,note:'',locked:false,students:1}],students:[],topics:[]};
afterEach(()=>{cleanup();vi.restoreAllMocks();vi.unstubAllGlobals();});

it('does not refetch source when assumption toggles and exposes print totals/trends',async()=>{
 const fetch=vi.fn(async(input:string|URL|Request)=>{
  const url=typeof input==='string'?input:input instanceof URL?input.pathname:input.url;
  if(url.includes('/teaching/source'))return Response.json({month:'2026-12',today:'2026-12-17',sessions:[{day:'2026-12-17',className:'4.1',slot:'S1',periods:2,makeUp:true}],versions:[],assume:false});
  if(url.includes('/headcount/source'))return Response.json({month:'2026-12',classes:[{id:'c1',name:'4.1',students:[{periods:[{from:'2026-12-01',off:null}]},{periods:[{from:'2026-11-01',off:'2026-12-05'}]}]}],notes:{c1:'Ghi chú tháng'}});
  return new Response(null,{status:204});
 });
 vi.stubGlobal('fetch',fetch);
 render(<StatsPage catalog={catalog}/>);
 expect(await screen.findByText('2 tiết trong tháng')).toBeTruthy();
 expect(screen.getByText('Số tiết theo ngày')).toBeTruthy();
 expect(screen.getByText('Số tiết theo tuần')).toBeTruthy();
 expect(screen.getByText('Số tiết theo tháng')).toBeTruthy();
 expect(screen.getByLabelText('Ghi chú 4.1')).toHaveProperty('value','Ghi chú tháng');
 const before=fetch.mock.calls.length;
 fireEvent.click(screen.getByLabelText('Giả định lịch từ hôm nay'));
 await waitFor(()=>expect(screen.getByText('2 tiết trong tháng')).toBeTruthy());
 expect(fetch.mock.calls.length).toBe(before);
 expect(document.querySelector('[data-trend]')).toBeTruthy();
});

it('does not keep the previous month printable or editable while a new month is loading',async()=>{
 let pending=false;vi.stubGlobal('fetch',vi.fn(async(path:string)=>{if(pending)return new Promise<Response>(()=>{});return Response.json(path.includes('/teaching/')?{month:'2026-12',today:'2026-12-17',sessions:[],versions:[],assume:false}:{month:'2026-12',classes:[],notes:{}});}));render(<StatsPage catalog={catalog}/>);await screen.findByText('0 tiết trong tháng');pending=true;fireEvent.change(screen.getByLabelText('Tháng thống kê'),{target:{value:'2027-01'}});expect(screen.queryByText('0 tiết trong tháng')).toBeNull();expect((screen.getByRole('button',{name:'Xuất PDF'})as HTMLButtonElement).disabled).toBe(true);
});