// @vitest-environment jsdom
import React from'react';import{it,expect,vi,afterEach}from'vitest';import{render,screen,fireEvent,cleanup}from'@testing-library/react';import TaskSummary from'./TaskSummary';
afterEach(cleanup);
it('uses the legacy task labels and enables reporting only when every item has enough passes',async()=>{
 const report=vi.fn(async()=>{}),data={day:'2026-12-18',topics:[],history:[],tasks:[{no:1,reported:false,items:[{topicId:'t',chude:'Thử',test:'Bài thử',times:2,thr:900,done:1}]}]};const view=render(<TaskSummary today={data} onReload={()=>{}} onReport={report}/>);expect((screen.getByRole('button',{name:'Báo giáo viên đã hoàn thành'})as HTMLButtonElement).disabled).toBe(true);expect(screen.getByText('Nhiệm vụ bài học')).toBeTruthy();data.tasks[0].items[0].done=2;view.rerender(<TaskSummary today={data} onReload={()=>{}} onReport={report}/>);fireEvent.click(screen.getByRole('button',{name:'Báo giáo viên đã hoàn thành'}));expect(report).toHaveBeenCalledWith(1);
});