import{useEffect,useMemo,useState}from'react';
import type{ExamGuardState}from'../lib/examGuard';
import{Button}from'./ui/button';
import'./exam-overlay.css';
interface Props{
 state:ExamGuardState;
 enabled:boolean;
 serverNow:string;
 fullscreenRequired:boolean;
 gateOpen:boolean;
 onUnderstand:()=>void;
 onEnterFullscreen:()=>void;
 onRedo:()=>void;
 onClose:()=>void;
 onRefresh:()=>void;
}
export default function ExamOverlay({state,enabled,serverNow,fullscreenRequired,gateOpen,onUnderstand,onEnterFullscreen,onRedo,onClose,onRefresh}:Props){
 const[seconds,setSeconds]=useState(state.warnSeconds);
 useEffect(()=>{setSeconds(state.warnSeconds);},[state.warnSeconds]);
 useEffect(()=>{if(state.phase!=='warn'||document.hidden)return;const timer=window.setInterval(()=>setSeconds(value=>Math.max(0,value-1)),1000);return()=>window.clearInterval(timer);},[state.phase]);
 const lockSeconds=useMemo(()=>{
  if(!state.lockUntil)return 0;
  const server=Date.parse(serverNow),lock=Date.parse(state.lockUntil);
  return Number.isFinite(server)&&Number.isFinite(lock)?Math.max(0,Math.ceil((lock-server)/1000)):0;
 },[serverNow,state.lockUntil]);
 const minutes=String(Math.floor(lockSeconds/60)).padStart(2,'0'),secs=String(lockSeconds%60).padStart(2,'0');
 if(!enabled||state.phase==='idle')return null;
 return<div id="exam-overlay"className="exam-overlay"role="alertdialog"aria-label="Chế độ thi">
  {state.phase==='busy'&&<section><h2>Đang ghi nhận…</h2></section>}
  {state.phase==='gate'&&!gateOpen&&<section><h2>Vào làm bài toàn màn hình</h2><p>Chế độ thi yêu cầu toàn màn hình.</p><Button onClick={onEnterFullscreen}>Vào làm bài (toàn màn hình)</Button><small>Máy không cho tự mở: nhấn F11 hoặc bật toàn màn hình bằng dấu ba chấm của trình duyệt.</small></section>}
  {state.phase==='gate'&&gateOpen&&null}
  {state.phase==='warn'&&<section><h2>Đã ghi nhận vi phạm</h2><p>Em hãy kiểm tra lại quy chế thi.</p><Button disabled={seconds>0}onClick={onUnderstand}>{seconds>0?`Em đã hiểu (${seconds})`:'Em đã hiểu'}</Button></section>}
  {state.phase==='dead'&&<section><h2>Bài làm đã bị hủy</h2>
   {state.action==='redo'&&<><p>Em có thể làm lại lượt thi mới.</p><Button onClick={onRedo}>Làm lại bài thi</Button></>}
   {state.action==='lock'&&<><p>Bài đang khóa.</p><strong>{minutes}:{secs}</strong>{lockSeconds===0&&<Button onClick={onRedo}>Làm lại bài thi</Button>}<Button variant="outline"onClick={onRefresh}>Kiểm tra mở khóa</Button></>}
   {state.action==='close'&&<><p>Bài thi đã đóng đến khi thầy/cô mở khóa.</p><Button variant="outline"onClick={onClose}>Đóng bài thi</Button><Button variant="outline"onClick={onRefresh}>Kiểm tra mở khóa</Button></>}
  </section>}
 </div>;
}
