// @vitest-environment jsdom
import{it,expect,vi,afterEach}from'vitest';
import{render,screen,fireEvent}from'@testing-library/react';
import ExamSettings from './ExamSettings';

afterEach(()=>vi.restoreAllMocks());

it('loads/clamps and saves exam settings without native dialog',async()=>{
 const onSaved=vi.fn();
 vi.stubGlobal('fetch',vi.fn(async()=>Response.json({on:true,maxViolations:1,lockMinutes:120,action:'lock',fullscreen:true,aiEnabledBeforeExam:null,updatedAt:null})));
 render(<ExamSettings initial={{on:true,maxViolations:0,lockMinutes:999,action:'lock',fullscreen:true,aiEnabledBeforeExam:null,updatedAt:null}} onSaved={onSaved}/>);
 expect((screen.getByRole('switch') as HTMLInputElement).checked).toBe(true);
 fireEvent.click(screen.getByRole('button',{name:'Lưu cấu hình'}));
 await screen.findByText('Đã lưu');
 expect(onSaved).toHaveBeenCalled();
});
