import {lazy,Suspense,useEffect,useState} from 'react';
import {NavLink,useLocation} from 'react-router-dom';
import {LayoutDashboard,School,Users,BookOpen,Upload,RefreshCw,Search} from 'lucide-react';
import {Button} from './ui/button';
import {apiFetch} from '../lib/api';
import type {UserSession} from './LoginPanel';
import type {TeacherTopic,TeacherCatalog} from '../../../../packages/shared/src/teacherCatalog';
import type {ImportScope} from '../../../../packages/shared/src/excelImport';
import './teacher-workspace.css';
import './roster-dialog.css';
import '../reference-themes.css';
import {sortStudents} from '../../../../packages/shared/src/students';
import {TopicAvailabilityAction} from './TopicAvailabilityAction';
import {ClassRowActions,StudentRowActions} from './RosterRowActions';
import type {RosterAction} from './RosterDialog';
const ExcelImportPanel=lazy(()=>import('./ExcelImportPanel'));
const RosterDialog=lazy(()=>import('./RosterDialog'));
const FormsImportDialog=lazy(()=>import('./FormsImportDialog'));
const navigation=[{path:'/giao-vien',title:'Tổng quan',icon:LayoutDashboard},{path:'/giao-vien/lop-hoc',title:'Lớp học',icon:School},{path:'/giao-vien/hoc-sinh',title:'Học sinh',icon:Users},{path:'/giao-vien/bo-de',title:'Bộ đề',icon:BookOpen}];
export function TeacherWorkspace({user,onLogout}:{user:UserSession;onLogout?:()=>void}){
 const location=useLocation(),path=location.pathname,section=path.startsWith('/giao-vien/lop-hoc')?'classes':path.startsWith('/giao-vien/hoc-sinh')?'students':path.startsWith('/giao-vien/bo-de')?'topics':'overview';
 const [catalog,setCatalog]=useState<TeacherCatalog|null>(null),[error,setError]=useState(''),[revision,setRevision]=useState(0),[importScope,setImportScope]=useState<ImportScope|null>(null);
 const [search,setSearch]=useState(''),[classId,setClassId]=useState(''),[grade,setGrade]=useState('');
 const [rosterAction,setRosterAction]=useState<RosterAction|null>(null);
 const [formsTopic,setFormsTopic]=useState<TeacherTopic|null>(null);
 useEffect(()=>{let active=true;void apiFetch<TeacherCatalog>('/api/teacher/catalog').then(value=>{if(active){setCatalog(value);setError('');}}).catch(e=>{if(active)setError(e.message);});return()=>{active=false;};},[revision]);
 useEffect(()=>{setSearch('');setClassId(new URLSearchParams(location.search).get('lop')||'');setGrade('');},[section,location.search]);
 const label=section==='classes'?'lớp học':section==='students'?'học sinh':'bộ đề',title=section==='overview'?'Tổng quan lớp học':section==='classes'?'Lớp học':section==='students'?'Học sinh':'Bộ đề';
 const matches=(value:string)=>value.toLocaleLowerCase('vi').includes(search.trim().toLocaleLowerCase('vi'));
 return <div className="teacher-frame">
  <aside className="teacher-sidebar"><div className="teacher-brand"><span>IC</span>IC3Learning</div><p>Không gian làm việc</p><nav aria-label="Quản lý giảng dạy">{navigation.map(n=><NavLink key={n.path} to={n.path} end={n.path==='/giao-vien'}><n.icon size={18}/>{n.title}</NavLink>)}</nav><div className="teacher-identity"><span>{user.displayName.slice(0,1).toUpperCase()}</span><div><b>{user.displayName}</b><small>Giáo viên</small></div></div></aside>
  <section className="teacher-content"><div className="teacher-topbar"><span>IC3Learning / {title}</span><div><span className="teacher-avatar">{user.displayName.slice(0,1).toUpperCase()}</span><b>{user.displayName}</b>{onLogout&&<Button variant="outline" size="sm" onClick={onLogout}>Đăng xuất</Button>}</div></div><div className="teacher-page-body"><header className="teacher-page-header"><div><p>KHÔNG GIAN GIẢNG DẠY</p><h1>{title}</h1></div>{section!=='overview'&&<div className="teacher-page-actions">{section==='classes'&&<Button disabled={!catalog} onClick={()=>setRosterAction({kind:'class.create'})}>Thêm lớp</Button>}{section==='students'&&<Button disabled={!catalog} onClick={()=>setRosterAction({kind:'student.create',classId:classId||undefined})}>Thêm học sinh</Button>}<Button variant="outline" disabled={!catalog} onClick={()=>setImportScope(section)}><Upload size={16}/>Import {label}</Button></div>}</header>
   <p className="teacher-page-description">{section==='overview'?'Chuẩn bị dữ liệu cho lớp học của bạn.':section==='classes'?'Danh sách lớp và thông tin lớp bạn quản lý.':section==='students'?'Danh sách học sinh, mã định danh và ghi chú theo lớp.':'Danh mục bộ đề liên kết Google Forms và tình trạng dữ liệu câu hỏi.'}</p>
   {error&&<div className="teacher-load-error"><p role="alert" className="form-error">{error}</p><Button variant="ghost" size="sm" onClick={()=>setRevision(v=>v+1)}><RefreshCw size={15}/>Thử tải lại</Button></div>}
   {!catalog&&!error&&<p role="status">Đang tải dữ liệu…</p>}
   {catalog&&<>{section==='overview'?<><div className="teacher-summary">{[{count:catalog.classes.length,label:'Lớp học',icon:School,path:'/giao-vien/lop-hoc'},{count:catalog.students.length,label:'Học sinh',icon:Users,path:'/giao-vien/hoc-sinh'},{count:catalog.topics.length,label:'Bộ đề',icon:BookOpen,path:'/giao-vien/bo-de'}].map(c=><NavLink key={c.path} to={c.path}><c.icon size={23}/><b>{c.count}</b><span>{c.label}</span></NavLink>)}</div><div className="teacher-start"><School size={26}/><div><h2>Bắt đầu từ danh sách lớp</h2><p>Vào Lớp học để nhập danh sách lớp, sau đó vào Học sinh để nhập các em. Mỗi chức năng có file mẫu riêng.</p></div></div></>:<>
    <div className="teacher-filters"><label><Search size={16}/><input aria-label="Tìm kiếm" placeholder={section==='classes'?'Tìm lớp học':section==='students'?'Tìm mã, họ tên hoặc ghi chú':'Tìm mã đề, chủ đề hoặc tên bộ đề'} value={search} onChange={e=>setSearch(e.target.value)}/></label>{section==='students'?<select aria-label="Lọc theo lớp" value={classId} onChange={e=>setClassId(e.target.value)}><option value="">Tất cả lớp</option>{catalog.classes.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select>:<select aria-label="Lọc theo khối" value={grade} onChange={e=>setGrade(e.target.value)}><option value="">Tất cả khối</option>{[3,4,5].map(g=><option key={g} value={g}>Khối {g}</option>)}</select>}</div>
    <div className="teacher-table-wrap"><table className="teacher-table">
     {section==='classes'?<><thead><tr><th>Lớp học</th><th>Khối</th><th>Học sinh</th><th>Ghi chú</th><th>Trạng thái</th><th>Thao tác</th></tr></thead><tbody>{catalog.classes.filter(c=>(!grade||String(c.grade)===grade)&&matches(c.name+' '+c.note)).map(c=><tr key={c.id}><td><NavLink className="class-badge" to={"/giao-vien/hoc-sinh?lop="+c.id}>{c.name}</NavLink></td><td>{c.grade}</td><td>{c.students}</td><td>{c.note||'—'}</td><td><span className="teacher-state">{c.locked?'Đang khóa':'Đang mở'}</span></td><td><ClassRowActions cls={c} onAction={setRosterAction}/></td></tr>)}</tbody></>:section==='students'?<><thead><tr><th>Lớp</th><th>Mã học sinh</th><th>Họ và tên</th><th>Ghi chú</th><th>Thao tác</th></tr></thead><tbody>{sortStudents(catalog.students).filter(s=>(!classId||s.classId===classId)&&matches((s.externalId||'')+' '+s.fullName+' '+s.note)).map(s=><tr key={s.id}><td>{catalog.classes.find(c=>c.id===s.classId)?.name}</td><td className="teacher-code">{s.externalId||'—'}</td><td><b>{s.fullName}</b></td><td>{s.note||'—'}</td><td><StudentRowActions student={s} onAction={setRosterAction}/></td></tr>)}</tbody></>:<><thead><tr><th>Mã đề</th><th>Khối</th><th>Chủ đề / Bộ đề</th><th>Số câu</th><th>Trạng thái</th><th>Thao tác</th></tr></thead><tbody>{catalog.topics.filter(t=>(!grade||String(t.grade)===grade)&&matches((t.externalId||t.id)+' '+t.subject+' '+t.title)).map(t=><tr key={t.id}><td>{t.externalId||t.id}{t.kind==='shared'&&<small className="teacher-shared">Kho chung</small>}</td><td>{t.grade}</td><td><small>{t.subject}</small><b>{t.title}</b>{t.formId&&<a href={'https://docs.google.com/forms/d/'+encodeURIComponent(t.formId)+'/edit'} target="_blank" rel="noreferrer">Mở Google Forms ↗</a>}</td><td>{t.questions}</td><td><span className={'teacher-state '+(t.ready?'ready':'waiting')}>{t.ready?'Sẵn sàng':t.questions?'Chờ kiểm tra':'Chờ dữ liệu Forms'}</span></td><td><div className="topic-row-actions"><Button size="sm" variant="outline" disabled={!t.formId} onClick={()=>setFormsTopic(t)}>Nhập từ Forms</Button>{t.kind==='teacher'&&<TopicAvailabilityAction topic={t} onSaved={()=>setRevision(v=>v+1)}/>}</div></td></tr>)}</tbody></>}
    </table></div><p className="teacher-table-note">{section==='classes'?'File lớp học chỉ nhập tên lớp, khối và ghi chú.':section==='students'?'Nhập học sinh vào các lớp đã có. Học sinh hiện có giữ nguyên PIN.':'Import bộ đề nhận mã, khối, chủ đề, tên và link chỉnh sửa Forms. Câu hỏi và đáp án được lấy từ Forms.'}</p>
   </>}</>}
  </div></section>
  {importScope&&<Suspense fallback={<p role="status">Đang mở công cụ nhập…</p>}><ExcelImportPanel scope={importScope} existingClasses={catalog?.classes||[]} onClose={()=>setImportScope(null)} onImported={()=>setRevision(v=>v+1)}/></Suspense>}
  {formsTopic&&<Suspense fallback={<p role="status">Đang mở nhập Forms…</p>}><FormsImportDialog topic={formsTopic} onClose={()=>setFormsTopic(null)} onSaved={()=>setRevision(v=>v+1)}/></Suspense>}
  {rosterAction&&<Suspense fallback={<p role="status">Đang mở quản lý…</p>}><RosterDialog action={rosterAction} classes={catalog?.classes||[]} onClose={()=>setRosterAction(null)} onSaved={()=>setRevision(v=>v+1)}/></Suspense>}
 </div>;
}
