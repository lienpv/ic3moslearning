import{useCallback,useEffect,useRef,useState}from'react';
import{examClient}from'./examClient';
import{initialExamGuard,reduceExamGuard,setExamHideContent,type ExamGuardState,type ExamGuardEvent}from'./examGuard';
import type{ExamViolationKind,ExamState}from'../../../../packages/shared/src/exam';
import{enqueueExamViolation,flushExamViolationQueue}from'./examViolationQueue';

export function useExamRuntime(topicId:string,attemptId:string,enabled=true){
 const[state,setState]=useState<ExamGuardState>(()=>initialExamGuard());
 const[stateEnvelope,setEnvelope]=useState<ExamState>({now:new Date().toISOString()});
 const[examEnabled,setExamEnabled]=useState(false);
 const lastAt=useRef(0),mounted=useRef(true);
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;setExamHideContent(false);};},[]);
 useEffect(()=>{
  if(!enabled||typeof window==='undefined')return;
  const flush=()=>void flushExamViolationQueue(input=>examClient.reportViolation(input));
  window.addEventListener('online',flush);flush();
  return()=>window.removeEventListener('online',flush);
 },[enabled]);
 useEffect(()=>{
  if(!enabled||!topicId||!attemptId)return;
  let active=true;
  const load=()=>void examClient.getStudentState(topicId).then(value=>{
   if(active&&mounted.current){setEnvelope(value);setExamEnabled(!value.off);setState(current=>reduceExamGuard(current,{type:'server',...value,action:value.action}));if(value.off)setExamHideContent(false);}
  }).catch(()=>{});
  load();const timer=window.setInterval(load,60000);const focus=()=>load();
  window.addEventListener('focus',focus);document.addEventListener('visibilitychange',focus);
  return()=>{active=false;window.clearInterval(timer);window.removeEventListener('focus',focus);document.removeEventListener('visibilitychange',focus);};
 },[enabled,topicId,attemptId]);
 const dispatch=useCallback((event:ExamGuardEvent)=>setState(current=>reduceExamGuard(current,event)),[]);
 const violate=useCallback(async(kind:ExamViolationKind)=>{
  const now=Date.now();
  if(now-lastAt.current<1500)return;
  lastAt.current=now;
  dispatch({type:'violation',at:now});
  try{
   const value=await examClient.reportViolation({eventId:crypto.randomUUID(),attemptId,topicId,kind});
   if(mounted.current){setEnvelope(value);dispatch({type:'server',...value,action:value.action});}
  }catch(error){
   const request={eventId:crypto.randomUUID(),attemptId,topicId,kind};
   enqueueExamViolation(request);
   if(mounted.current)dispatch({type:'server',count:state.count,max:state.max,action:state.action,state:state.count>=state.max?'dead':'run'});
  }
 },[attemptId,dispatch,state.count,state.max,state.action,topicId]);
 const refresh=useCallback(()=>void examClient.getStudentState(topicId).then(value=>{
  if(mounted.current){setEnvelope(value);setExamEnabled(!value.off);setState(current=>reduceExamGuard(current,{type:'server',...value,action:value.action}));}
 }).catch(()=>{}),[topicId]);
 return{state,stateEnvelope,examEnabled,dispatch,violate,refresh};
}
