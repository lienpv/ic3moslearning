import {lazy,Suspense,useEffect,useState} from 'react';
import {BookOpen,Users,GraduationCap} from 'lucide-react';
import {apiFetch} from '../lib/api';
import type {UserSession} from './LoginPanel';
import {Button} from './ui/button';
const ExcelImportPanel=lazy(()=>import('./ExcelImportPanel'));
interface OverviewData{classes:{id:string;name:string;students:number}[];topics:number;questions:number;submissions:number}
export function Overview({user}:{user:UserSession}){
 const [data,setData]=useState<OverviewData|null>(null),[error,setError]=useState(''),[importOpen,setImportOpen]=useState(false),[revision,setRevision]=useState(0);
 useEffect(()=>{if(user.kind!=='teacher')return;let current=true;void apiFetch<OverviewData>('/api/teacher/overview').then(value=>{if(current){setData(value);setError('');}}).catch(e=>{if(current)setError(e.message);});return()=>{current=false;};},[user,revision]);
 return <><h2>{user.kind==='teacher'?'Tổng quan lớp học':'Chào em, '+user.displayName+'!'}</h2>
  {user.kind==='student'?<div className="empty-lessons"><BookOpen size={39}/><h3>Góc học tập của em</h3><p>Em đã vào lớp thành công. Chức năng làm bài chưa mở; em có thể quay lại khi thầy cô thông báo.</p></div>:error?<p role="alert" className="form-error">{error}</p>:!data?<p>Đang tải lớp học…</p>:<>
   <div className="overview-totals"><span><Users size={18}/><b>{data.classes.length}</b> lớp học</span><span><BookOpen size={18}/><b>{data.topics}</b> bộ đề</span><span><GraduationCap size={18}/><b>{data.submissions}</b> bài nộp</span></div>
   <div className="class-list">{data.classes.length?data.classes.map(c=><div key={c.id}><span className="class-badge">{c.name}</span><span>{c.students} học sinh</span></div>):<p>Chưa có lớp học. Danh sách sẽ hiện sau khi nhập dữ liệu.</p>}</div>
   <Button className="overview-import" onClick={()=>setImportOpen(true)}>Nhập dữ liệu từ Excel</Button>
  </>}
  {user.kind==='teacher'&&importOpen&&<Suspense fallback={<p role="status">Đang mở công cụ nhập…</p>}><ExcelImportPanel onClose={()=>setImportOpen(false)} onImported={()=>setRevision(v=>v+1)}/></Suspense>}
 </>;
}
