import {useCallback,useEffect,useRef,useState} from 'react';
interface Prompt{message:string;confirmLabel:string;cancelLabel:string}
export function useConfirmDialog(){
 const [prompt,setPrompt]=useState<Prompt|null>(null),pending=useRef<((answer:boolean)=>void)|null>(null),mounted=useRef(true);
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;pending.current?.(false);pending.current=null;};},[]);
 const ask=useCallback((value:Prompt)=>new Promise<boolean>(resolve=>{if(!mounted.current||pending.current){resolve(false);return;}pending.current=resolve;setPrompt(value);}),[]);
 const finish=useCallback((answer:boolean)=>{const resolve=pending.current;pending.current=null;setPrompt(null);resolve?.(answer);},[]);
 return {ask,cancel:useCallback(()=>finish(false),[finish]),confirmation:prompt?<ConfirmationDialog prompt={prompt}onAnswer={finish}/>:null};
}
function ConfirmationDialog({prompt,onAnswer}:{prompt:Prompt;onAnswer:(answer:boolean)=>void}){
 const ref=useRef<HTMLDialogElement>(null);
 useEffect(()=>{const node=ref.current!;if(typeof node.showModal==='function')node.showModal();else node.setAttribute('open','');return()=>{if(node.open&&typeof node.close==='function')node.close();};},[]);
 return <dialog ref={ref}className="study-confirm"role="alertdialog"aria-modal="true"aria-labelledby="study-confirm-message"onCancel={e=>{e.preventDefault();onAnswer(false);}}onClick={e=>{if(e.target===ref.current)onAnswer(false);}}><span className="study-confirm-icon"aria-hidden="true">?</span><p id="study-confirm-message">{prompt.message}</p><div><button autoFocus className="study-result-secondary"onClick={()=>onAnswer(false)}>{prompt.cancelLabel}</button><button className="study-red-button"onClick={()=>onAnswer(true)}>{prompt.confirmLabel}</button></div></dialog>;
}
