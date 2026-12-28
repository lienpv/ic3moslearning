import{useEffect,useState,useRef}from'react';
import{createPortal}from'react-dom';
import type{ExamGuardState}from'../lib/examGuard';
import{Button}from'./ui/button';
import'./exam-overlay.css';
interface Props{state:ExamGuardState;enabled:boolean;serverNow:string;fullscreenRequired:boolean;gateOpen:boolean;onUnderstand:()=>void;onEnterFullscreen:()=>void;onRedo:()=>void;onClose:()=>void;onRefresh:()=>void}
export default function ExamOverlay({state,enabled,serverNow,gateOpen,onUnderstand,onEnterFullscreen,onRedo,onClose,onRefresh}:Props){
 const seconds=state.warnSeconds;const[lockSeconds,setLockSeconds]=useState(0);
 const understand=useRef(onUnderstand);understand.current=onUnderstand;
 useEffect(()=>{
  const remaining=state.lockUntil?Math.max(0,Date.parse(state.lockUntil)-Date.parse(serverNow)):0;
  const started=performance.now();
  const tick=()=>setLockSeconds(Math.max(0,Math.ceil((remaining-(performance.now()-started))/1000)));
  tick();const timer=window.setInterval(tick,250);return()=>window.clearInterval(timer);
 },[serverNow,state.lockUntil]);
 const minutes=String(Math.floor(lockSeconds/60)).padStart(2,'0'),secs=String(lockSeconds%60).padStart(2,'0');
 if(!enabled||state.phase==='idle'||state.phase==='gate'&&gateOpen)return null;
 return createPortal(<div id="exam-overlay"className="exam-overlay"role="alertdialog"aria-modal="true"aria-label="Chế độ thi">
  {state.phase==='busy'&&<section><h2>Đang ghi nhận…</h2><Button variant="outline"onClick={onRefresh}>Thử lại</Button></section>}
  {state.phase==='gate'&&<section><h2>Vào làm bài toàn màn hình</h2><p>Chế độ thi yêu cầu toàn màn hình.</p><Button onClick={onEnterFullscreen}>Vào làm bài (toàn màn hình)</Button><small>Máy không cho tự mở: nhấn F11 hoặc bật toàn màn hình bằng dấu ba chấm của trình duyệt.</small></section>}
  {state.phase==='warn'&&<section><h2>Đã ghi nhận vi phạm</h2><p>Em hãy kiểm tra lại quy chế thi.</p><Button disabled={seconds>0}onClick={()=>{if(seconds===0)understand.current();}}>{seconds>0?`Em đã hiểu (${seconds})`:'Em đã hiểu'}</Button></section>}
  {state.phase==='dead'&&<section><h2>Bài làm đã bị hủy</h2>
   {state.action==='redo'&&<><p>Em có thể làm lại lượt thi mới.</p><Button onClick={onRedo}>Làm lại bài thi</Button></>}
   {state.action==='lock'&&<><p>Bài đang khóa.</p><strong>{minutes}:{secs}</strong>{lockSeconds===0&&<Button onClick={onRedo}>Làm lại bài thi</Button>}<Button variant="outline"onClick={onRefresh}>Kiểm tra mở khóa</Button></>}
   {state.action==='close'&&<><p>Bài thi đã đóng đến khi thầy/cô mở khóa.</p><Button variant="outline"onClick={onClose}>Đóng bài thi</Button><Button variant="outline"onClick={onRefresh}>Kiểm tra mở khóa</Button></>}
  </section>}
 </div>,document.body);
}
