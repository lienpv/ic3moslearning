import {lazy,Suspense,useEffect,useRef,useState} from 'react';
import {NavLink,useLocation,useNavigate} from 'react-router-dom';
import {School,Users,BookOpen,Upload,RefreshCw,Search,ChevronDown,KeyRound,Trash2} from 'lucide-react';
import {Button} from './ui/button';
import {apiFetch} from '../lib/api';
import {TeacherCacheProvider} from '../lib/teacherCache';
import {useAutoSuggestion} from '../lib/useAutoClass';
import {readTeacherPref,writeTeacherPref} from '../lib/teacherPrefs';
import type {UserSession} from './LoginPanel';
import type {TeacherTopic,TeacherCatalog,SchoolRecord,SchoolsResponse,TeacherUserRecord,TeacherUsersResponse} from '../../../../packages/shared/src/teacherCatalog';
import {buildSchoolTree,formatClassOptionLabel,hasPermission,loginModeLabel,resolveLoginMode} from '../../../../packages/shared/src/teacherCatalog';
import type {ImportScope} from '../../../../packages/shared/src/excelImport';
import {TeacherNavigation} from './TeacherNavigation';
import {LiveScheduleBar} from './LiveScheduleBar';
import {teacherMenuItem} from './teacher-menu';
import './teacher-workspace.css';
import './roster-dialog.css';
import '../reference-themes.css';
import {compareClassNames,compareStudentNames,formatBirthDateVN,sortClasses} from '../../../../packages/shared/src/students';
import {TopicAvailabilityAction} from './TopicAvailabilityAction';
import {ClassRowActions,StudentRowActions} from './RosterRowActions';
import type {RosterAction} from './RosterDialog';
import type {RosterBulkAction} from './RosterBulkDialog';
import TopicActions from '../pages/teacher/components/TopicActions';
import type {TopicAction} from '../pages/teacher/components/TopicDialog';
import '../pages/teacher/teacher-content.css';
const QuestionBankPage=lazy(()=>import('../pages/teacher/QuestionBankPage'));
const TopicDialog=lazy(()=>import('../pages/teacher/components/TopicDialog'));
const QuestionEditorPage=lazy(()=>import('../pages/teacher/QuestionEditorPage'));
const ExcelImportPanel=lazy(()=>import('./ExcelImportPanel'));
const RosterDialog=lazy(()=>import('./RosterDialog'));
const RosterBulkDialog=lazy(()=>import('./RosterBulkDialog'));
const FormsImportDialog=lazy(()=>import('./FormsImportDialog'));
const AssignmentsPage=lazy(()=>import('../pages/teacher/AssignmentsPage'));
const ResultsPage=lazy(()=>import('../pages/teacher/ResultsPage'));
const DashboardPage=lazy(()=>import('../pages/teacher/DashboardPage'));
const StatsPage=lazy(()=>import('../pages/teacher/StatsPage'));
const AttendancePage=lazy(()=>import('../pages/teacher/AttendancePage'));
const TimetablePage=lazy(()=>import('../pages/teacher/TimetablePage'));
const PeriodTimesPage=lazy(()=>import('../pages/teacher/PeriodTimesPage'));
const SettingsPage=lazy(()=>import('../pages/teacher/SettingsPage'));
const AiPage=lazy(()=>import('../pages/teacher/AiPage'));
const SchoolsPage=lazy(()=>import('../pages/teacher/SchoolsPage'));
const TeachersPage=lazy(()=>import('../pages/teacher/TeachersPage'));
const StudentLoginPage=lazy(()=>import('../pages/teacher/StudentLoginPage'));
const PermissionsPage=lazy(()=>import('../pages/teacher/PermissionsPage'));
const DatabasePage=lazy(()=>import('../pages/teacher/DatabasePage'));
export function TeacherWorkspace(props:{user:UserSession;onLogout?:()=>void}){const key=props.user.schoolId+'/'+props.user.id+'/'+(props.user.role||'teacher');return <TeacherCacheProvider key={key}><TeacherWorkspaceContent key={key}{...props}/></TeacherCacheProvider>;}
function TeacherWorkspaceContent({user,onLogout}:{user:UserSession;onLogout?:()=>void}){
 const accountKey=user.schoolId+'/'+user.id;
 const isAdmin=user.role==='admin';
 const canManageTeachers=isAdmin||hasPermission(user,'manage_teachers');
 const location=useLocation(),navigate=useNavigate(),path=location.pathname,isBankList=['/giao-vien/chuong-trinh','/giao-vien/chu-de','/giao-vien/bo-de'].includes(path),menuItem=teacherMenuItem(path),blankPage=!!(menuItem&&'blank' in menuItem&&menuItem.blank),configurationPage=path==='/giao-vien/cau-hinh'||path==='/giao-vien/che-do-thi'||path==='/giao-vien/ai-tich-hop',section=blankPage?'blank':configurationPage?'settings':isBankList?'bank':path.startsWith('/giao-vien/truong-trung-tam')?'schools':path.startsWith('/giao-vien/giao-vien')?'teachers':path.startsWith('/giao-vien/dang-nhap')?'login-modes':path.startsWith('/giao-vien/phan-quyen')?'permissions':path.startsWith('/giao-vien/co-so-du-lieu')?'database':path==='/giao-vien'?'dashboard':path.startsWith('/giao-vien/lop-hoc')?'classes':path.startsWith('/giao-vien/hoc-sinh')?'students':path.startsWith('/giao-vien/diem-danh')?'attendance':path.startsWith('/giao-vien/thoi-khoa-bieu')?'timetable':path.startsWith('/giao-vien/gio-ra-vao')?'period-times':path.startsWith('/giao-vien/bo-de')?'topics':path.startsWith('/giao-vien/giao-bai')?'assignments':path.startsWith('/giao-vien/ket-qua')?'results':path.startsWith('/giao-vien/dashboard')?'dashboard':path.startsWith('/giao-vien/thong-ke')?'stats':'overview';
 let editorId:string|null=null;try{if(path.startsWith('/giao-vien/bo-de/'))editorId=decodeURIComponent(path.slice('/giao-vien/bo-de/'.length));}catch{editorId='';}
 const [topicAction,setTopicAction]=useState<{action:TopicAction;topic?:TeacherTopic}|null>(null),[catalogLoading,setCatalogLoading]=useState(true);
 const [catalog,setCatalog]=useState<TeacherCatalog|null>(null),[error,setError]=useState(''),[catalogRevision,setCatalogRevision]=useState(0),[schoolsRevision,setSchoolsRevision]=useState(0),[usersRevision,setUsersRevision]=useState(0),[importScope,setImportScope]=useState<ImportScope|null>(null);
 const [schools,setSchools]=useState<SchoolRecord[]>([]),[teachers,setTeachers]=useState<TeacherUserRecord[]>([]);
 const [search,setSearch]=useState(''),[classId,setClassId]=useState(''),[grade,setGrade]=useState(''),[schoolFilter,setSchoolFilter]=useState('');
 const [rosterAction,setRosterAction]=useState<RosterAction|null>(null);
 const [rosterBulkAction,setRosterBulkAction]=useState<RosterBulkAction|null>(null);
 const [selectedIds,setSelectedIds]=useState<string[]>([]);
 const [bulkMenuOpen,setBulkMenuOpen]=useState(false);
 const bulkMenuRef=useRef<HTMLDivElement>(null);
 const [formsTopic,setFormsTopic]=useState<TeacherTopic|null>(null);
 useEffect(()=>{let active=true;setCatalogLoading(true);void apiFetch<TeacherCatalog>('/api/teacher/catalog').then(value=>{if(active){setCatalog({...value,classes:sortClasses(value.classes)});setError('');}}).catch(e=>{if(active)setError(e.message);}).finally(()=>{if(active)setCatalogLoading(false);});return()=>{active=false;};},[catalogRevision]);
 useEffect(()=>{
  let active=true;
  void apiFetch<SchoolsResponse>('/api/teacher/schools').then(value=>{if(active&&Array.isArray(value?.schools))setSchools(value.schools);}).catch(()=>{});
  return()=>{active=false;};
 },[schoolsRevision]);
 useEffect(()=>{
  let active=true;
  if(canManageTeachers)void apiFetch<TeacherUsersResponse>('/api/teacher/users').then(value=>{if(active&&Array.isArray(value?.users))setTeachers(value.users);}).catch(()=>{});
  else setTeachers([]);
  return()=>{active=false;};
 },[usersRevision,canManageTeachers]);
 const reloadAll=()=>{setCatalogRevision(v=>v+1);setSchoolsRevision(v=>v+1);setUsersRevision(v=>v+1);};
 const reloadCatalog=()=>setCatalogRevision(v=>v+1);
 useEffect(()=>{setTopicAction(null);setSelectedIds([]);setBulkMenuOpen(false);},[location.pathname]);
 useEffect(()=>{
  if(!bulkMenuOpen)return;
  const onPointer=(e:MouseEvent)=>{if(bulkMenuRef.current&&!bulkMenuRef.current.contains(e.target as Node))setBulkMenuOpen(false);};
  const onKey=(e:KeyboardEvent)=>{if(e.key==='Escape')setBulkMenuOpen(false);};
  document.addEventListener('mousedown',onPointer);
  document.addEventListener('keydown',onKey);
  return()=>{document.removeEventListener('mousedown',onPointer);document.removeEventListener('keydown',onKey);};
 },[bulkMenuOpen]);
 const manualSchoolFilter=useRef(false);
 const explicitQueryClass=useRef(false);
 useEffect(()=>{
  setSearch('');
  manualSchoolFilter.current=false;
  const queryClass=new URLSearchParams(location.search).get('lop');
  explicitQueryClass.current=!!queryClass;
  if(queryClass){setClassId(queryClass);writeTeacherPref(accountKey,'students.classId',queryClass);}
  else{setClassId(readTeacherPref(accountKey,'students.classId')||'');}
  const savedGrade=readTeacherPref(accountKey,'classes.grade');
  setGrade(savedGrade==='3'||savedGrade==='4'||savedGrade==='5'?savedGrade:'');
  setSchoolFilter(readTeacherPref(accountKey,'classes.schoolId')||'');
 },[section,location.search,accountKey]);
 const schoolTree=buildSchoolTree(schools);
 const showSchoolColumn=schools.length>1||catalog?.classes.some(c=>!!c.schoolId&&c.schoolId!==user.schoolId)||new Set((catalog?.classes||[]).map(c=>c.schoolId).filter(Boolean)).size>1;
 const autoSuggestion=useAutoSuggestion(catalog?.classes,undefined,{enabled:showSchoolColumn&&(section==='classes'||section==='students')});
 useEffect(()=>{
  if(!showSchoolColumn||manualSchoolFilter.current||!autoSuggestion?.schoolId)return;
  if(section!=='classes'&&section!=='students')return;
  if(section==='students'&&explicitQueryClass.current)return;
  if(schools.some(s=>s.id===autoSuggestion.schoolId))setSchoolFilter(autoSuggestion.schoolId);
 },[showSchoolColumn,section,autoSuggestion,schools]);
 const effectiveSchoolFilter=schoolFilter&&schools.some(s=>s.id===schoolFilter)?schoolFilter:'';
 const classesInSchool=!effectiveSchoolFilter?(catalog?.classes||[]):(catalog?.classes||[]).filter(c=>c.schoolId===effectiveSchoolFilter||c.parentSchoolId===effectiveSchoolFilter);
 const effectiveClassId=classId&&(!catalog||classesInSchool.some(c=>c.id===classId))?classId:'';
 const matches=(value:string)=>value.toLocaleLowerCase('vi').includes(search.trim().toLocaleLowerCase('vi'));
 const visibleClasses=sortClasses(classesInSchool.filter(c=>(!grade||String(c.grade)===grade)&&matches(c.name+' '+(c.schoolLabel||c.schoolName||'')+' '+(c.teacherName||'')+' '+c.note)));
 const classById=new Map(classesInSchool.map(c=>[c.id,c]));
 const visibleStudents=catalog?catalog.students.filter(s=>{const cls=classById.get(s.classId);if(!cls)return false;return (!effectiveClassId||s.classId===effectiveClassId)&&matches(s.fullName+' '+(s.birthDate||'')+' '+formatBirthDateVN(s.birthDate)+' '+s.note);}).sort((a,b)=>{const ca=classById.get(a.classId),cb=classById.get(b.classId);return compareClassNames(ca?.name||'',cb?.name||'')||compareStudentNames(a.fullName,b.fullName);}):[];
 const selectedClasses=section==='classes'?visibleClasses.filter(c=>selectedIds.includes(c.id)):[];
 const selectedStudents=section==='students'?visibleStudents.filter(s=>selectedIds.includes(s.id)):[];
 const selectedCount=section==='classes'?selectedClasses.length:section==='students'?selectedStudents.length:0;
 const selectedClassIdSet=new Set(selectedClasses.map(c=>c.id));
 const selectedClassPinTargets=(catalog?.students||[]).filter(s=>selectedClassIdSet.has(s.classId)&&s.active!==false);
 const resetPinTargets=selectedStudents.filter(s=>s.active!==false);
 const label=section==='classes'?'lớp học':section==='students'?'học sinh':section==='assignments'?'giao bài':'bộ đề',title=menuItem?.title??(section==='settings'?'Cấu hình':section==='overview'?'Tổng quan lớp học':section==='classes'?'Lớp học':section==='students'?'Học sinh':section==='attendance'?'Điểm danh':section==='timetable'?'Thời khóa biểu':section==='period-times'?'Giờ ra vào lớp':section==='assignments'?'Giao bài':section==='results'?'Theo dõi kết quả':section==='dashboard'?'Dashboard':section==='stats'?'Thống kê':'Bộ đề');
 const activeTopic=editorId!==null?catalog?.topics.find(topic=>topic.id===editorId)||null:null;
 return <div className="teacher-frame">
  <TeacherNavigation displayName={user.displayName}role={user.role}/>
  <section className="teacher-content"><div className="teacher-topbar">{editorId===null?<h1 className="teacher-topbar-title">{title}</h1>:<span className="teacher-topbar-title">{activeTopic?`${title} · ${activeTopic.title}`:title}</span>}<LiveScheduleBar classes={catalog?.classes} showSchool={showSchoolColumn} enabled={!!catalog}/><div><span className="teacher-avatar">{user.displayName.slice(0,1).toUpperCase()}</span><b>{user.displayName}</b>{onLogout&&<Button variant="outline" size="sm" onClick={onLogout}>Đăng xuất</Button>}</div></div><div className="teacher-page-body">
   {!blankPage&&error&&<div className="teacher-load-error"><p role="alert" className="form-error">{error}</p><Button variant="ghost" size="sm" onClick={reloadAll}><RefreshCw size={15}/>Thử tải lại</Button></div>}
   {!blankPage&&section!=='settings'&&section!=='schools'&&section!=='teachers'&&section!=='permissions'&&section!=='database'&&!catalog&&!error&&<p role="status">Đang tải dữ liệu…</p>}
   {section==='schools'&&<Suspense fallback={<p role="status">Đang mở Trường/Trung tâm…</p>}><SchoolsPage onChanged={()=>setSchoolsRevision(v=>v+1)}/></Suspense>}{section==='teachers'&&<Suspense fallback={<p role="status">Đang mở Giáo viên…</p>}><TeachersPage user={user} storageKey={accountKey} onChanged={()=>setUsersRevision(v=>v+1)}/></Suspense>}{section==='permissions'&&<Suspense fallback={<p role="status">Đang mở Phân quyền…</p>}><PermissionsPage user={user} onChanged={()=>setUsersRevision(v=>v+1)}/></Suspense>}{section==='database'&&<Suspense fallback={<p role="status">Đang mở Cơ sở dữ liệu…</p>}><DatabasePage user={user} onChanged={reloadAll}/></Suspense>}{section==='bank'&&<Suspense fallback={<p role="status">Đang mở ngân hàng đề…</p>}><QuestionBankPage view={path.endsWith('/chuong-trinh')?'programs':path.endsWith('/chu-de')?'subjects':'tests'}user={user}onChanged={bank=>{if(bank)setCatalog(current=>current?{...current,topics:bank.tests}:current);else reloadCatalog();}}/></Suspense>}{section==='settings'&&<Suspense fallback={<p role="status">Đang tải cấu hình…</p>}>{path==='/giao-vien/ai-tich-hop'?<AiPage user={user} schools={schools} classes={catalog?.classes} storageKey={accountKey}/>:<SettingsPage schools={schools} classes={catalog?.classes} storageKey={accountKey} fields={path==='/giao-vien/che-do-thi'?['exam']:undefined}/>}</Suspense>}{!blankPage&&section!=='settings'&&section!=='schools'&&section!=='teachers'&&section!=='permissions'&&section!=='database'&&section!=='bank'&&catalog&&<>{editorId!==null?<Suspense fallback={<p role="status">Đang mở soạn câu hỏi…</p>}>{catalog.topics.some(topic=>topic.id===editorId)?<QuestionEditorPage key={editorId}topic={catalog.topics.find(topic=>topic.id===editorId)!}onChanged={reloadCatalog}/>:catalogLoading?<p role="status">Đang tải bộ đề…</p>:<div className="question-empty"><p role="alert">Không tìm thấy bộ đề trong danh sách của bạn.</p><NavLink to="/giao-vien/bo-de">Về danh sách bộ đề</NavLink></div>}</Suspense>:section==='login-modes'?<Suspense fallback={<p role="status">Đang mở Đăng nhập…</p>}><StudentLoginPage user={user} classes={catalog.classes} students={catalog.students} schools={schools} storageKey={accountKey} onChanged={reloadCatalog}/></Suspense>:section==='overview'?<><div className="teacher-summary">{[{count:catalog.classes.length,label:'Lớp học',icon:School,path:'/giao-vien/lop-hoc'},{count:catalog.students.length,label:'Học sinh',icon:Users,path:'/giao-vien/hoc-sinh'},{count:catalog.topics.length,label:'Bộ đề',icon:BookOpen,path:'/giao-vien/bo-de'}].map(c=><NavLink key={c.path} to={c.path}><c.icon size={23}/><b>{c.count}</b><span>{c.label}</span></NavLink>)}</div><div className="teacher-start"><School size={26}/><div><h2>Bắt đầu từ danh sách lớp</h2><p>Vào Lớp học để nhập danh sách lớp, sau đó vào Học sinh để nhập các em. Mỗi chức năng có file mẫu riêng.</p></div></div></>:section==='attendance'?<Suspense fallback={<p role="status">Đang mở Điểm danh…</p>}><AttendancePage revision={catalogRevision}storageKey={accountKey}notes={Object.fromEntries(catalog.students.map(student=>[student.id,student.note]))}classes={catalog.classes}schools={schools}onAddStudent={(classId,enrolledOn)=>setRosterAction({kind:'student.create',classId,enrolledOn})}/></Suspense>:section==='timetable'?<Suspense fallback={<p role="status">Đang mở Thời khóa biểu…</p>}><TimetablePage classes={catalog.classes}/></Suspense>:section==='period-times'?<Suspense fallback={<p role="status">Đang mở giờ ra vào…</p>}><PeriodTimesPage schools={schools} classes={catalog.classes} storageKey={accountKey}/></Suspense>:section==='assignments'?<Suspense fallback={<p role="status">Đang mở Giao bài…</p>}><AssignmentsPage catalog={catalog}schools={schools}storageKey={accountKey}/></Suspense>:section==='results'?<Suspense fallback={<p role="status">Đang mở Kết quả…</p>}><ResultsPage catalog={catalog}schools={schools}storageKey={accountKey}/></Suspense>:section==='dashboard'?<Suspense fallback={<p role="status">Đang mở Dashboard…</p>}><DashboardPage catalog={catalog}schools={schools}storageKey={accountKey}/></Suspense>:section==='stats'?<Suspense fallback={<p role="status">Đang mở Thống kê…</p>}><StatsPage catalog={catalog} view={path.endsWith('/so-tiet-day')?'teaching':path.endsWith('/so-luong-hoc-sinh')?'headcount':undefined}/></Suspense>:<>
    <div className="teacher-filters">{showSchoolColumn&&(section==='classes'||section==='students')&&<label className="teacher-filter-field"><span>Trường / Cơ sở</span><select aria-label="Lọc theo trường hoặc cơ sở" value={effectiveSchoolFilter} onChange={e=>{const next=e.target.value;manualSchoolFilter.current=true;setSchoolFilter(next);setSelectedIds([]);setBulkMenuOpen(false);writeTeacherPref(accountKey,'classes.schoolId',next);if(section==='students')setClassId('');}}><option value="">Tất cả</option>{schoolTree.map(s=><option key={s.id} value={s.id}>{s.isBranch?`└ ${s.name}`:s.name}</option>)}</select></label>}{section==='students'?<label className="teacher-filter-field"><span>Lớp</span><select aria-label="Lọc theo lớp" value={effectiveClassId} onChange={e=>{const next=e.target.value;setClassId(next);setSelectedIds([]);setBulkMenuOpen(false);writeTeacherPref(accountKey,'students.classId',next);}}><option value="">Tất cả</option>{classesInSchool.map(c=><option key={c.id} value={c.id}>{formatClassOptionLabel(c,catalog.classes)}</option>)}</select></label>:<label className="teacher-filter-field"><span>Khối</span><select aria-label="Lọc theo khối" value={grade} onChange={e=>{const next=e.target.value;setGrade(next);setSelectedIds([]);setBulkMenuOpen(false);writeTeacherPref(accountKey,'classes.grade',next);}}><option value="">Tất cả</option>{[3,4,5].map(g=><option key={g} value={g}>Khối {g}</option>)}</select></label>}<label className="teacher-filter-field teacher-filter-search"><span>Tìm kiếm</span><span className="teacher-search-box"><Search size={15}/><input aria-label="Tìm kiếm" placeholder={section==='classes'?'Tìm lớp học':section==='students'?'Tìm họ tên, ngày sinh hoặc ghi chú':'Tìm mã đề, chủ đề hoặc tên bộ đề'} value={search} onChange={e=>{setSearch(e.target.value);setSelectedIds([]);setBulkMenuOpen(false);}}/></span></label>{(section==='classes'||section==='students'||section==='topics')&&<div className="teacher-page-actions teacher-toolbar-actions">{section==='topics'&&<><Button variant="outline"disabled={!catalog.topics.some(topic=>topic.kind==='teacher')}onClick={()=>setTopicAction({action:'rename-subject'})}>Đổi tên chủ đề</Button><Button disabled={!catalog}onClick={()=>setTopicAction({action:'create'})}>Thêm bộ đề</Button><Button variant="outline"size="sm"disabled={catalogLoading}onClick={reloadCatalog}><RefreshCw size={15}/>Tải lại danh sách</Button></>}{section==='classes'&&<Button disabled={!catalog} onClick={()=>setRosterAction({kind:'class.create'})}>Thêm lớp</Button>}{section==='students'&&<Button disabled={!catalog} onClick={()=>setRosterAction({kind:'student.create',classId:effectiveClassId||undefined})}>Thêm học sinh</Button>}{(section==='classes'||section==='students')&&<div className="teacher-bulk-menu" ref={bulkMenuRef}><Button type="button" variant="outline" className={'teacher-bulk-trigger'+(selectedCount?' is-active':'')} disabled={!catalog} aria-haspopup="menu" aria-expanded={bulkMenuOpen} onClick={()=>setBulkMenuOpen(open=>!open)}>{selectedCount?`Thao tác hàng loạt (${selectedCount})`:'Thao tác hàng loạt'}<ChevronDown size={15}/></Button>{bulkMenuOpen&&<div className="teacher-bulk-dropdown" role="menu">{section==='classes'?<>{!selectedCount&&<div className="teacher-bulk-hint">Chọn lớp trong bảng để thao tác hàng loạt</div>}<button type="button" role="menuitem" disabled={!selectedClassPinTargets.length} onClick={()=>{setBulkMenuOpen(false);setRosterBulkAction({kind:'classes.reset-pin',classes:selectedClasses,students:selectedClassPinTargets});}}><KeyRound size={15}/><span>{selectedClasses.length?`Đặt lại PIN (${selectedClasses.length} lớp · ${selectedClassPinTargets.length} HS)`:'Đặt lại PIN theo lớp'}</span></button><div className="teacher-bulk-divider"/><button type="button" role="menuitem" className="is-danger" disabled={!selectedClasses.length} onClick={()=>{setBulkMenuOpen(false);setRosterBulkAction({kind:'classes.delete',classes:selectedClasses});}}><Trash2 size={15}/><span>{selectedClasses.length?`Xóa lớp (${selectedClasses.length})`:'Xóa lớp'}</span></button>{selectedCount>0&&<><div className="teacher-bulk-divider"/><button type="button" role="menuitem" className="is-muted" onClick={()=>{setSelectedIds([]);setBulkMenuOpen(false);}}><span>Bỏ chọn ({selectedCount})</span></button></>}</>:<>{!selectedCount&&<div className="teacher-bulk-hint">Chọn học sinh trong bảng để thao tác hàng loạt</div>}<button type="button" role="menuitem" disabled={!resetPinTargets.length} onClick={()=>{setBulkMenuOpen(false);setRosterBulkAction({kind:'students.reset-pin',students:resetPinTargets});}}><KeyRound size={15}/><span>{resetPinTargets.length?`Đặt lại PIN (${resetPinTargets.length})`:'Đặt lại PIN'}</span></button><div className="teacher-bulk-divider"/><button type="button" role="menuitem" className="is-danger" disabled={!selectedStudents.length} onClick={()=>{setBulkMenuOpen(false);setRosterBulkAction({kind:'students.delete',students:selectedStudents});}}><Trash2 size={15}/><span>{selectedStudents.length?`Xóa học sinh (${selectedStudents.length})`:'Xóa học sinh'}</span></button>{selectedCount>0&&<><div className="teacher-bulk-divider"/><button type="button" role="menuitem" className="is-muted" onClick={()=>{setSelectedIds([]);setBulkMenuOpen(false);}}><span>Bỏ chọn ({selectedCount})</span></button></>}</>}</div>}</div>}<Button variant="outline" disabled={!catalog} onClick={()=>setImportScope(section)}><Upload size={15}/>Import {label}</Button></div>}</div>
    <div className="teacher-table-wrap"><table className="teacher-table">
     {section==='classes'?<><thead><tr><th><input type="checkbox" aria-label="Chọn tất cả lớp" disabled={!visibleClasses.length} checked={!!visibleClasses.length&&selectedClasses.length===visibleClasses.length} onChange={e=>setSelectedIds(e.target.checked?visibleClasses.map(c=>c.id):[])}/></th><th>Lớp học</th><th>Khối</th>{showSchoolColumn&&<th>Trường / Cơ sở</th>}{(isAdmin||user.role==='manager')&&<th>Giáo viên</th>}<th>Học sinh</th><th>Ghi chú</th><th>Chế độ đăng nhập</th><th>Thao tác</th></tr></thead><tbody>{visibleClasses.map(c=>{const mode=resolveLoginMode(c);const classActiveStudents=catalog.students.filter(s=>s.classId===c.id&&s.active!==false);return <tr key={c.id}><td><input type="checkbox" aria-label={'Chọn lớp '+c.name} checked={selectedClasses.some(x=>x.id===c.id)} onChange={e=>setSelectedIds(cur=>e.target.checked?[...cur,c.id]:cur.filter(id=>id!==c.id))}/></td><td><NavLink className="class-badge" to={"/giao-vien/hoc-sinh?lop="+c.id}>{c.name}</NavLink></td><td>{c.grade}</td>{showSchoolColumn&&<td>{c.schoolLabel||c.schoolName||'—'}</td>}{(isAdmin||user.role==='manager')&&<td>{c.teacherName||'—'}</td>}<td>{c.students}</td><td>{c.note||'—'}</td><td><span className={'teacher-state '+(mode==='free'?'is-login-free':mode==='pin'?'is-lock-pin':'is-lock-attendance')}>{loginModeLabel(mode)}</span></td><td><ClassRowActions cls={c} canResetPin={classActiveStudents.length>0} onResetPin={cls=>setRosterBulkAction({kind:'classes.reset-pin',classes:[cls],students:classActiveStudents})} onAction={setRosterAction}/></td></tr>;})}</tbody></>:section==='students'?<><thead><tr><th><input type="checkbox" aria-label="Chọn tất cả học sinh" disabled={!visibleStudents.length} checked={!!visibleStudents.length&&selectedStudents.length===visibleStudents.length} onChange={e=>setSelectedIds(e.target.checked?visibleStudents.map(s=>s.id):[])}/></th><th>Lớp</th><th>Họ và tên</th><th>Ngày sinh</th><th>Ghi chú</th><th>Thao tác</th></tr></thead><tbody>{visibleStudents.map(s=>{const cls=catalog.classes.find(c=>c.id===s.classId);return <tr key={s.id}><td><input type="checkbox" aria-label={'Chọn học sinh '+s.fullName} checked={selectedStudents.some(x=>x.id===s.id)} onChange={e=>setSelectedIds(cur=>e.target.checked?[...cur,s.id]:cur.filter(id=>id!==s.id))}/></td><td>{cls?formatClassOptionLabel(cls,catalog.classes):''}</td><td><b>{s.fullName}</b></td><td className="teacher-date-cell">{formatBirthDateVN(s.birthDate)}</td><td>{s.note||'—'}</td><td><StudentRowActions student={s} onAction={setRosterAction}/></td></tr>;})}</tbody></>:<><thead><tr><th>Mã đề</th><th>Khối</th><th>Chủ đề / Bộ đề</th><th>Số câu</th><th>Trạng thái</th><th>Thao tác</th></tr></thead><tbody>{catalog.topics.filter(t=>(!grade||String(t.grade)===grade)&&matches((t.externalId||t.id)+' '+t.subject+' '+t.title)).map(t=><tr key={t.id}><td>{t.externalId||t.id}{t.kind==='shared'&&<small className="teacher-shared">Kho chung</small>}</td><td>{t.grade}</td><td><small>{t.subject}</small><b>{t.title}</b>{t.formId&&<a href={'https://docs.google.com/forms/d/'+encodeURIComponent(t.formId)+'/edit'} target="_blank" rel="noreferrer">Mở Google Forms ↗</a>}</td><td>{t.questions}</td><td><span className={'teacher-state '+(t.ready?'ready':'waiting')}>{t.ready?'Sẵn sàng':t.questions?'Chờ kiểm tra':t.formId?'Chờ dữ liệu Forms':'Chưa có câu hỏi'}</span></td><td><div className="topic-row-actions"><TopicActions topic={t}onAction={(action,topic)=>setTopicAction({action,topic})}/><Button size="sm" variant="outline" disabled={!t.formId} onClick={()=>setFormsTopic(t)}>Nhập từ Forms</Button>{t.kind==='teacher'&&<TopicAvailabilityAction topic={t} onSaved={reloadCatalog}/>}</div></td></tr>)}</tbody></>}
    </table></div><p className="teacher-table-note">{section==='classes'?'File lớp học chỉ nhập tên lớp, khối và ghi chú.':section==='students'?'Nhập học sinh vào các lớp đã có. Học sinh hiện có giữ nguyên PIN.':'Import bộ đề nhận mã, khối, chủ đề, tên và link chỉnh sửa Forms. Bạn có thể soạn câu hỏi trực tiếp hoặc nhập từ Forms.'}</p>
   </>}</>}
  </div></section>
  {topicAction&&<Suspense fallback={<p role="status">Đang mở quản lý bộ đề…</p>}><TopicDialog key={topicAction.action+'/'+(topicAction.topic?.id||'new')}action={topicAction.action}topic={topicAction.topic}defaultGrade={grade?Number(grade):4}topics={catalog?.topics||[]}onClose={refresh=>{setTopicAction(null);if(refresh)reloadCatalog();}}onSaved={id=>{setTopicAction(null);reloadCatalog();if(id)navigate('/giao-vien/bo-de/'+encodeURIComponent(id));}}/></Suspense>}
  {importScope&&<Suspense fallback={<p role="status">Đang mở công cụ nhập…</p>}><ExcelImportPanel scope={importScope} existingClasses={catalog?.classes||[]} schools={schools} defaultSchoolId={effectiveSchoolFilter||user.schoolId} onClose={()=>setImportScope(null)} onImported={reloadCatalog}/></Suspense>}
  {formsTopic&&<Suspense fallback={<p role="status">Đang mở nhập Forms…</p>}><FormsImportDialog topic={formsTopic} onClose={()=>setFormsTopic(null)} onSaved={reloadCatalog}/></Suspense>}
  {rosterAction&&<Suspense fallback={<p role="status">Đang mở quản lý…</p>}><RosterDialog action={rosterAction} classes={catalog?.classes||[]} schools={schools} defaultSchoolId={effectiveSchoolFilter||user.schoolId} teachers={teachers} currentUserId={user.id} isAdmin={isAdmin} onClose={()=>setRosterAction(null)} onSaved={reloadCatalog}/></Suspense>}
  {rosterBulkAction&&<Suspense fallback={<p role="status">Đang mở thao tác hàng loạt…</p>}><RosterBulkDialog action={rosterBulkAction} classes={catalog?.classes||[]} onClose={()=>setRosterBulkAction(null)} onSaved={()=>{setSelectedIds([]);reloadCatalog();}}/></Suspense>}
 </div>;
}
