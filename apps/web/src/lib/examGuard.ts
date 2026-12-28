export type ExamGuardPhase='idle'|'busy'|'warn'|'dead'|'gate';
export interface ExamGuardState{phase:ExamGuardPhase;count:number;max:number;warnSeconds:number;lastViolationAt:number|null;action:'redo'|'lock'|'close';lockUntil:string|null}
export type ExamGuardEvent=
 |{type:'violation';at:number}
 |{type:'server';off?:true;count?:number;max?:number;state?:'run'|'dead';action?:'redo'|'lock'|'close';lockUntil?:string|null}
 |{type:'warnTick'}
 |{type:'understood'}
 |{type:'enterGate'}
 |{type:'exitGate'}
 |{type:'reset'};
export const initialExamGuard=(action:'redo'|'lock'|'close'='redo'):ExamGuardState=>({phase:'idle',count:0,max:3,warnSeconds:5,lastViolationAt:null,action,lockUntil:null});
export function reduceExamGuard(state:ExamGuardState,event:ExamGuardEvent):ExamGuardState{
 if(event.type==='violation'){
  if(state.lastViolationAt!==null&&event.at-state.lastViolationAt<1500)return state;
  return{...state,phase:'busy',lastViolationAt:event.at};
 }
 if(event.type==='server'){
  if(event.off)return initialExamGuard(state.action);
  const count=event.count??state.count,max=event.max??state.max,dead=event.state==='dead'||count>=max;
  const warned=count>state.count;
  const phase=dead?'dead':count<state.count?'idle':warned?'warn':state.phase==='busy'?'idle':state.phase==='dead'?'idle':state.phase;
  return{...state,phase,count,max,action:event.action??state.action,lockUntil:event.lockUntil??null,warnSeconds:warned?5:state.warnSeconds};
 }
 if(event.type==='warnTick')return state.phase==='warn'?{...state,warnSeconds:Math.max(0,state.warnSeconds-1)}:state;
 if(event.type==='understood')return state.phase==='warn'&&state.warnSeconds===0?{...state,phase:'idle'}:state;
 if(event.type==='enterGate')return{...state,phase:'gate'};
 if(event.type==='exitGate')return{...state,phase:'idle'};
 if(event.type==='reset')return initialExamGuard(state.action);
 return state;
}
export function isFullscreenActive(doc:Pick<Document,'fullscreenElement'>,win:Window):boolean{
 if(doc.fullscreenElement)return true;
 const width=win.screen?.availWidth||win.innerWidth,height=win.screen?.availHeight||win.innerHeight;
 return win.innerWidth>=width-4&&win.innerHeight>=height-4;
}
export function setExamHideContent(enabled:boolean){
 document.body.classList.toggle('exh',enabled);
}

export interface ExamGuardEventAttachment{enabled:boolean;fullscreen:boolean;onViolation:(kind:'chuot_phai'|'roi_trang'|'toan_man_hinh'|'phim_tat')=>void}
export function attachExamGuard({enabled,fullscreen,onViolation}:ExamGuardEventAttachment):()=>void{
 if(!enabled||typeof window==='undefined'||typeof document==='undefined')return()=>{};
 let last=0,wasFullscreen=isFullscreenActive(document,window);
 const report=(kind:'chuot_phai'|'roi_trang'|'toan_man_hinh'|'phim_tat')=>{const now=Date.now();if(now-last<1500)return;last=now;onViolation(kind);};
 const context=(event:MouseEvent)=>{event.preventDefault();report('chuot_phai');};
 const blur=()=>{setExamHideContent(true);report('roi_trang');};
 const focus=()=>setExamHideContent(false);
 const visibility=()=>{if(document.hidden){setExamHideContent(true);report('roi_trang');}else setExamHideContent(false);};
 const copy=(event:ClipboardEvent)=>{event.preventDefault();report('phim_tat');};
 const print=(event:Event)=>{event.preventDefault?.();report('phim_tat');};
 const keydown=(event:KeyboardEvent)=>{
  const blocked=event.key==='F12'||event.key==='PrintScreen'||(event.altKey&&event.key==='Tab')||(event.ctrlKey&&['c','x','u','p','s','l'].includes(event.key.toLowerCase()));
  if(blocked){event.preventDefault();report('phim_tat');}
 };
 const keyup=(event:KeyboardEvent)=>{if(event.key==='PrintScreen')report('phim_tat');};
 const mouseleave=(event:MouseEvent)=>{if(event.clientY<=0)setExamHideContent(true);};
 const mouseenter=()=>setExamHideContent(false);
 const fullscreenChange=()=>{const active=isFullscreenActive(document,window);if(fullscreen&&wasFullscreen&&!active)report('toan_man_hinh');wasFullscreen=active;};
 const resize=()=>{const active=isFullscreenActive(document,window);if(fullscreen&&wasFullscreen&&!active)report('toan_man_hinh');wasFullscreen=active;};
 document.addEventListener('contextmenu',context);window.addEventListener('blur',blur);window.addEventListener('focus',focus);
 document.addEventListener('visibilitychange',visibility);document.addEventListener('copy',copy);document.addEventListener('cut',copy);
 document.addEventListener('paste',copy);document.addEventListener('beforeprint',print);
 document.addEventListener('keydown',keydown);document.addEventListener('keyup',keyup);
 document.documentElement.addEventListener('mouseleave',mouseleave);document.documentElement.addEventListener('mouseenter',mouseenter);
 document.addEventListener('fullscreenchange',fullscreenChange);window.addEventListener('resize',resize);
 return()=>{
  setExamHideContent(false);
  document.removeEventListener('contextmenu',context);window.removeEventListener('blur',blur);window.removeEventListener('focus',focus);
  document.removeEventListener('visibilitychange',visibility);document.removeEventListener('copy',copy);document.removeEventListener('cut',copy);
  document.removeEventListener('paste',copy);document.removeEventListener('beforeprint',print);
  document.removeEventListener('keydown',keydown);document.removeEventListener('keyup',keyup);
  document.documentElement.removeEventListener('mouseleave',mouseleave);document.documentElement.removeEventListener('mouseenter',mouseenter);
  document.removeEventListener('fullscreenchange',fullscreenChange);window.removeEventListener('resize',resize);
 };
}
