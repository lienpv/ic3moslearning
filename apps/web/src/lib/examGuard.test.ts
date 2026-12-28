// @vitest-environment jsdom
import{describe,it,expect,vi,afterEach}from'vitest';
import{initialExamGuard,reduceExamGuard,attachExamGuard,setExamHideContent}from'./examGuard';
import{enqueueExamViolation,flushExamViolationQueue,readExamQueue,EXAM_QUEUE_KEY}from'./examViolationQueue';

afterEach(()=>{document.body.className='';localStorage.clear();vi.restoreAllMocks();});

describe('exam guard state',()=>{
 it('does not warn on initial policy load or repeat an acknowledged warning on polling',()=>{
  let state=reduceExamGuard(initialExamGuard(),{type:'server',count:0,max:3,state:'run'});
  expect(state.phase).toBe('idle');
  state=reduceExamGuard(state,{type:'server',count:1,max:3,state:'run'});
  for(let i=0;i<5;i++)state=reduceExamGuard(state,{type:'warnTick'});
  state=reduceExamGuard(state,{type:'understood'});
  expect(reduceExamGuard(state,{type:'server',count:1,max:3,state:'run'}).phase).toBe('idle');
  expect(reduceExamGuard(state,{type:'server',count:1,max:1,state:'run'}).phase).toBe('idle');
 });
 it('moves idle to busy, warn and dead from server results',()=>{
  let state=reduceExamGuard(initialExamGuard(),'skip' as never);
  state=reduceExamGuard(state,{type:'violation',at:1000});
  expect(state.phase).toBe('busy');
  state=reduceExamGuard(state,{type:'server',count:1,max:3,state:'run'});
  expect(state.phase).toBe('warn');
  state=reduceExamGuard(state,{type:'server',count:3,max:3,state:'dead',action:'lock',lockUntil:'2026-12-24T10:05:00.000Z'});
  expect(state.phase).toBe('dead');expect(state.action).toBe('lock');
 });
 it('dedupes client violations within 1500 ms',()=>{
  let state=reduceExamGuard(initialExamGuard(),{type:'violation',at:1000});
  state=reduceExamGuard(state,{type:'violation',at:2000});
  expect(state.lastViolationAt).toBe(1000);
 });
 it('server off returns idle and clears hidden content state',()=>{
  setExamHideContent(true);expect(document.body.classList.contains('exh')).toBe(true);
  const state=reduceExamGuard({...initialExamGuard(),phase:'dead'}, {type:'server',off:true,now:''} as any);
  expect(state.phase).toBe('idle');
 });
 it('warn countdown unlocks only at zero',()=>{
  let state=reduceExamGuard(initialExamGuard(),{type:'server',count:1,max:3,state:'run'});
  for(let i=0;i<5;i++)state=reduceExamGuard(state,{type:'warnTick'});
  expect(state.warnSeconds).toBe(0);state=reduceExamGuard(state,{type:'understood'});expect(state.phase).toBe('idle');
 });
});

describe('exam browser guard',()=>{
 it('attaches and cleans listener for context menu and mouseleave',()=>{
  const onViolation=vi.fn(),cleanup=attachExamGuard({enabled:true,fullscreen:false,onViolation});
  document.documentElement.dispatchEvent(new MouseEvent('mouseleave',{clientY:-1}));
  expect(document.body.classList.contains('exh')).toBe(true);
  document.documentElement.dispatchEvent(new MouseEvent('mouseenter'));
  expect(document.body.classList.contains('exh')).toBe(false);
  document.dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true}));
  expect(onViolation).toHaveBeenCalledWith('chuot_phai');
  cleanup();expect(document.body.classList.contains('exh')).toBe(false);
 });
 it('does not attach when policy is off',()=>{
  const onViolation=vi.fn();const cleanup=attachExamGuard({enabled:false,fullscreen:true,onViolation});
  document.dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true}));
  expect(onViolation).not.toHaveBeenCalled();cleanup();
 });
});

describe('exam violation replay queue',()=>{
 it('keeps ownership separate and preserves new events appended during a flush',async()=>{
  const one={eventId:'e1',attemptId:'a1',topicId:'t1',kind:'roi_trang'as const};
  const two={...one,eventId:'e2'};
  enqueueExamViolation(one,localStorage,'school/A');enqueueExamViolation(two,localStorage,'school/B');
  await flushExamViolationQueue(async()=>{enqueueExamViolation({...one,eventId:'e3'},localStorage,'school/A');},localStorage,'school/A');
  expect(readExamQueue(localStorage,'school/A').map(row=>row.eventId)).toEqual(['e3']);
  expect(readExamQueue(localStorage,'school/B')).toEqual([two]);
 });
 it('queues and flushes in order',async()=>{
  const one={eventId:'e1',attemptId:'a1',topicId:'t1',kind:'roi_trang'as const};
  const two={eventId:'e2',attemptId:'a1',topicId:'t1',kind:'chuot_phai'as const};
  enqueueExamViolation(one);enqueueExamViolation(two);
  expect(readExamQueue()).toEqual([one,two]);
  const sent:string[]=[];await flushExamViolationQueue(async input=>{sent.push(input.eventId);});
  expect(sent).toEqual(['e1','e2']);expect(JSON.parse(localStorage.getItem(EXAM_QUEUE_KEY)||'[]')).toEqual([]);
 });
 it('keeps remaining queue if send fails',async()=>{
  const one={eventId:'e1',attemptId:'a1',topicId:'t1',kind:'roi_trang'as const};
  enqueueExamViolation(one);await expect(flushExamViolationQueue(async()=>{throw Error('offline');})).resolves.toBeUndefined();
  expect(readExamQueue()).toEqual([one]);
 });
});
