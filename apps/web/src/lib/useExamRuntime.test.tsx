// @vitest-environment jsdom
import{afterEach,it,expect,vi}from'vitest';
import{renderHook,waitFor,act,cleanup}from'@testing-library/react';
import{useExamRuntime}from'./useExamRuntime';
import{examClient}from'./examClient';
import{readExamQueue}from'./examViolationQueue';
import{ApiError}from'./api';
afterEach(()=>{cleanup();localStorage.clear();vi.restoreAllMocks();});
const running={now:new Date().toISOString(),count:0,max:3,state:'run'as const,action:'redo'as const};
it('loads quietly and retries the original violation ID after an unknown network result',async()=>{
 vi.spyOn(examClient,'getStudentState').mockResolvedValue(running);
 const report=vi.spyOn(examClient,'reportViolation').mockRejectedValueOnce(new ApiError(0,'offline')).mockResolvedValue({...running,count:1});
 const hook=renderHook(()=>useExamRuntime('t1','a1',true,'school/A'));
 await waitFor(()=>expect(hook.result.current.examEnabled).toBe(true));
 expect(hook.result.current.state.phase).toBe('idle');
 await act(()=>hook.result.current.violate('roi_trang'));
 const queued=readExamQueue(localStorage,'school/A');expect(queued).toHaveLength(1);expect(readExamQueue(localStorage,'school/B')).toEqual([]);
 await act(async()=>{window.dispatchEvent(new Event('online'));});
 await waitFor(()=>expect(report).toHaveBeenCalledTimes(2));
 expect(report.mock.calls[0]).toEqual(report.mock.calls[1]);expect(report.mock.calls[1][1]).toBe('school/A');
 await waitFor(()=>expect(readExamQueue(localStorage,'school/A')).toEqual([]));
});
it('ignores a late policy response for the previous attempt and resets a disabled runtime',async()=>{
 let late!:(value:typeof running)=>void;
 vi.spyOn(examClient,'getStudentState').mockImplementationOnce(()=>new Promise(resolve=>{late=resolve;})).mockResolvedValue({...running,off:true});
 const hook=renderHook(({id,enabled})=>useExamRuntime('t1',id,enabled,'school/A'),{initialProps:{id:'a1',enabled:true}});
 await waitFor(()=>expect(late).toBeTypeOf('function'));
 hook.rerender({id:'a2',enabled:false});
 await act(async()=>late({...running,count:3}));
 expect(hook.result.current.examEnabled).toBe(false);expect(hook.result.current.state.phase).toBe('idle');
});
