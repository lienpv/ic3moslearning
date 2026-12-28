import{useCallback,useEffect,useRef,useState}from'react';
import{examClient}from'./examClient';
import{initialExamGuard,reduceExamGuard,setExamHideContent,type ExamGuardState,type ExamGuardEvent}from'./examGuard';
import type{ExamViolationKind,ExamState}from'../../../../packages/shared/src/exam';
import{enqueueExamViolation,flushExamViolationQueue,readExamQueue}from'./examViolationQueue';

export function useExamRuntime(topicId:string,attemptId:string,enabled=true,owner=''){
 const[state,setState]=useState<ExamGuardState>(()=>initialExamGuard());
 const[stateEnvelope,setEnvelope]=useState<ExamState>({off:true,now:new Date().toISOString()});
 const[examEnabled,setExamEnabled]=useState(false);
 const lastAt=useRef(0),context=useRef(''),generation=useRef(0);
 const identity=owner+'/'+topicId+'/'+attemptId;
 context.current=identity;
 const accept=useCallback((value:ExamState)=>{
  setEnvelope(value);setExamEnabled(!value.off);
  setState(current=>reduceExamGuard(current,{type:'server',...value}));
  if(value.off)setExamHideContent(false);
 },[]);
 const dispatch=useCallback((event:ExamGuardEvent)=>setState(current=>reduceExamGuard(current,event)),[]);
 const refresh=useCallback(async()=>{
  const current=identity,request=++generation.current;
  try{
   await flushExamViolationQueue(async input=>{const value=await examClient.reportViolation(input,owner);if(context.current===current&&input.attemptId===attemptId)accept(value);},localStorage,owner);
   if(readExamQueue(localStorage,owner).some(input=>input.attemptId===attemptId))return;
   const value=await examClient.getStudentState(topicId,owner);if(context.current===current&&request===generation.current)accept(value);
  }catch{}
 },[identity,topicId,attemptId,owner,accept]);
 useEffect(()=>{
  context.current=identity;
  lastAt.current=0;setState(initialExamGuard());setExamEnabled(false);setExamHideContent(false);
  setEnvelope({off:true,now:new Date().toISOString()});
  if(!enabled||!topicId||!attemptId)return;
  let active=true;
  const flush=async()=>{
   await flushExamViolationQueue(async input=>{
    const value=await examClient.reportViolation(input,owner);
    if(active&&context.current===identity&&input.attemptId===attemptId){generation.current++;accept(value);}
   },localStorage,owner);
   if(active)await refresh();
  };
  void flush();const timer=window.setInterval(()=>void refresh(),60000);
  const focus=()=>{if(!document.hidden)void flush();};
  window.addEventListener('online',focus);window.addEventListener('focus',focus);document.addEventListener('visibilitychange',focus);
  return()=>{active=false;if(context.current===identity)context.current='';generation.current++;window.clearInterval(timer);window.removeEventListener('online',focus);window.removeEventListener('focus',focus);document.removeEventListener('visibilitychange',focus);setExamHideContent(false);};
 },[enabled,identity,topicId,attemptId,owner,accept,refresh]);
 useEffect(()=>{
  if(state.phase!=='warn')return;
  const timer=window.setInterval(()=>{if(!document.hidden)dispatch({type:'warnTick'});},1000);
  return()=>window.clearInterval(timer);
 },[state.phase,dispatch]);
 const violate=useCallback(async(kind:ExamViolationKind)=>{
  const now=Date.now();if(now-lastAt.current<1500)return;lastAt.current=now;
  const current=identity,input={eventId:crypto.randomUUID(),attemptId,topicId,kind};
  dispatch({type:'violation',at:now});
  // Persist the original ID before sending. Unknown responses replay the same event.
  try{enqueueExamViolation(input,localStorage,owner);}catch{}
  await flushExamViolationQueue(async request=>{
   const value=await examClient.reportViolation(request,owner);
   if(context.current===current&&request.attemptId===attemptId){generation.current++;accept(value);}
  },localStorage,owner);
 },[identity,topicId,attemptId,owner,dispatch,accept]);
 return{state,stateEnvelope,examEnabled,dispatch,violate,refresh};
}
