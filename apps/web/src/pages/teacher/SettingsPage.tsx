import {useEffect, useMemo, useRef, useState} from 'react';
import {Info, RefreshCw, ShieldAlert, SlidersHorizontal, Sparkles} from 'lucide-react';
import {Button} from '../../components/ui/button';
import {apiFetch} from '../../lib/api';
import {useAutoSuggestion} from '../../lib/useAutoClass';
import {readTeacherPref, writeTeacherPref} from '../../lib/teacherPrefs';
import {buildSchoolTree, type SchoolRecord, type TeacherClass} from '../../../../../packages/shared/src/teacherCatalog';
import {sortClasses} from '../../../../../packages/shared/src/students';
import ExamSettings from './ExamSettings';
import './settings-ai.css';

type Key = 'exam' | 'ai';
type Flags = Record<Key, boolean>;
interface Configuration {
 schoolId?: string;
 school: Flags;
 classes: {id: string; name: string; preferences: Flags; effective: Flags}[];
}
const labels: Record<Key, string> = {
 exam: 'Chế độ thi',
 ai: 'Trợ giúp với AI'
};
const descriptions: Record<Key, string> = {
 exam: 'Giám sát rời tab/thu nhỏ màn hình và tạm tắt trợ giúp AI để đảm bảo tính nghiêm túc khi kiểm tra.',
 ai: 'Cho phép học sinh xem gợi ý và lời giải từng bước do Gemini tạo trong khi ôn tập.'
};

export default function SettingsPage({fields, schools = [], classes, storageKey}:{fields?:Key[]; schools?:SchoolRecord[]; classes?:TeacherClass[]; storageKey?:string} = {}) {
 const assignableSchools = useMemo(() => schools.filter(s => s.assigned !== false), [schools]);
 const schoolTree = useMemo(() => buildSchoolTree(assignableSchools), [assignableSchools]);
 const manualSchool = useRef(false);
 const [schoolId, setSchoolId] = useState(() => {
  if (assignableSchools.length <= 1) return assignableSchools[0]?.id || '';
  const saved = readTeacherPref(storageKey, 'settings.schoolId');
  return saved && assignableSchools.some(s => s.id === saved) ? saved : assignableSchools[0]?.id || '';
 });
 const suggestion = useAutoSuggestion(classes, undefined, {
  enabled: assignableSchools.length > 1 && !!classes?.length,
 });
 useEffect(() => {
  if (assignableSchools.length <= 1 || manualSchool.current || !suggestion?.schoolId) return;
  if (assignableSchools.some(s => s.id === suggestion.schoolId)) setSchoolId(suggestion.schoolId);
 }, [assignableSchools, suggestion]);
 const effectiveSchoolId = assignableSchools.length <= 1
  ? (assignableSchools[0]?.id || '')
  : (schoolId && assignableSchools.some(s => s.id === schoolId) ? schoolId : assignableSchools[0]?.id || '');

 const [config, setConfig] = useState<Configuration | null>(null);
 const [scope, setScope] = useState('');
 const [busy, setBusy] = useState(false);
 const [loading, setLoading] = useState(true);
 const [error, setError] = useState('');
 const [revision, reload] = useState(0);

 useEffect(() => {
  let active = true;
  setLoading(true);
  setScope('');
  const query = effectiveSchoolId ? `?schoolId=${encodeURIComponent(effectiveSchoolId)}` : '';
  apiFetch<Configuration>('/api/teacher/settings' + query)
   .then(data => {if (active) setConfig(data);})
   .catch(e => {if (active) setError(e.message);})
   .finally(() => {if (active) setLoading(false);});
  return () => {active = false;};
 }, [revision, effectiveSchoolId]);

 async function change(key: Key, enabled: boolean) {
  setBusy(true);
  setError('');
  try {
   const updated = await apiFetch<Configuration>('/api/teacher/settings', {
    method: 'PUT',
    body: JSON.stringify({classId: scope || null, ...(effectiveSchoolId ? {schoolId: effectiveSchoolId} : {}), key, enabled})
   });
   setConfig(updated);
  } catch (e) {
   setError(e instanceof Error ? e.message : 'Chưa lưu được cấu hình.');
   reload(value => value + 1);
  } finally {
   setBusy(false);
  }
 }

 const orderedClasses = useMemo(() => sortClasses(config?.classes || []), [config?.classes]);
 const activeFields = fields ?? (Object.keys(labels) as Key[]);
 const singleField = activeFields.length === 1 ? activeFields[0] : null;
 const selectedClass = orderedClasses.find(row => row.id === scope);
 const settings = selectedClass?.effective ?? config?.school;
 const scopeName = selectedClass ? `Lớp ${selectedClass.name}` : 'Toàn trường';

 const eyebrowText = singleField === 'exam'
  ? 'CHẾ ĐỘ THI / ÔN TẬP'
  : singleField === 'ai'
   ? 'TRỢ GIÚP HỌC TẬP VỚI AI'
   : 'CẤU HÌNH CHUNG';
 const titleText = singleField === 'exam'
  ? 'Bật / tắt giám sát thi'
  : singleField === 'ai'
   ? 'Quyền xem trợ giúp AI'
   : 'Cấu hình lớp học';

 let pillClass = 'is-off';
 let pillText = scopeName;
 if (settings && singleField === 'exam') {
  pillClass = settings.exam ? 'is-exam-on' : 'is-off';
  pillText = settings.exam ? `${scopeName}: Đang bật thi` : `${scopeName}: Ôn tập`;
 } else if (settings && singleField === 'ai') {
  const aiOn = settings.ai && !settings.exam;
  pillClass = settings.exam ? 'is-exam-on' : aiOn ? 'is-ai-on' : 'is-off';
  pillText = settings.exam
   ? `${scopeName}: Tắt do đang thi`
   : aiOn
    ? `${scopeName}: Đang bật AI`
    : `${scopeName}: Đang tắt AI`;
 }

 return <section className="regular-page settings-stack">
  {error && <div role="alert" className="config-error-banner">
   <span>{error}</span>
   <Button size="sm" variant="outline" disabled={loading} onClick={() => {
    setError('');
    reload(value => value + 1);
   }}><RefreshCw size={14}/>Tải lại</Button>
  </div>}
  {loading && !config && <p role="status">Đang tải cấu hình…</p>}
  {config && settings && (
   <div className="config-card">
    <div className="config-card-head">
     <div>
      <p className={'config-card-eyebrow' + (singleField === 'ai' ? ' is-ai' : singleField === 'exam' ? ' is-exam' : '')}>
       {eyebrowText}
      </p>
      <h2 className="config-card-title">
       {singleField === 'exam' ? <ShieldAlert size={19}/> : singleField === 'ai' ? <Sparkles size={19}/> : <SlidersHorizontal size={19}/>}
       <span>{titleText}</span>
      </h2>
      <p className="config-card-subtitle">
       Chọn phạm vi <b>Toàn trường</b> hoặc từng lớp để áp dụng riêng.
      </p>
     </div>
     <span className={'config-status-pill ' + pillClass}>
      <span className="pill-dot" aria-hidden="true"/>
      {pillText}
     </span>
    </div>

    <div className="config-scope-bar">
     {assignableSchools.length > 1 && (
      <label className="config-scope-field">
       <span>Trường / Cơ sở</span>
       <select aria-label="Trường / Cơ sở cấu hình" value={effectiveSchoolId} disabled={busy || loading} onChange={e => {
        const next = e.target.value;
        manualSchool.current = true;
        setSchoolId(next);
        writeTeacherPref(storageKey, 'settings.schoolId', next);
       }}>
        {schoolTree.map(s => <option key={s.id} value={s.id}>{s.isBranch ? `└ ${s.name}` : s.name}</option>)}
       </select>
      </label>
     )}
     <label className="config-scope-field">
      <span>Phạm vi</span>
      <select value={scope} disabled={busy || loading} onChange={e => setScope(e.target.value)}>
       <option value="">Toàn trường</option>
       {orderedClasses.map(row => <option key={row.id} value={row.id}>{row.name}</option>)}
      </select>
     </label>
    </div>

    {singleField && orderedClasses.length > 0 && (
     <div className="config-class-strip" aria-label="Chọn nhanh lớp học">
      <button
       type="button"
       className={'config-class-chip' + (scope === '' ? ' is-selected' : '')}
       disabled={busy || loading}
       onClick={() => setScope('')}
      >
       <span className={'chip-dot' + (singleField === 'exam' && config.school.exam ? ' is-exam-on' : singleField === 'ai' && config.school.ai && !config.school.exam ? ' is-ai-on' : '')}/>
       Toàn trường
      </button>
      {orderedClasses.map(row => {
       const dotClass = singleField === 'exam'
        ? (row.effective.exam ? ' is-exam-on' : '')
        : (row.effective.ai && !row.effective.exam ? ' is-ai-on' : '');
       return (
        <button
         key={row.id}
         type="button"
         className={'config-class-chip' + (scope === row.id ? ' is-selected' : '')}
         disabled={busy || loading}
         onClick={() => setScope(row.id)}
        >
         <span className={'chip-dot' + dotClass}/>
         {row.name}
        </button>
       );
      })}
     </div>
    )}

    <div className="config-switch-list">
     {activeFields.map(key => {
      const checked = key === 'ai' ? settings.ai && !settings.exam : settings[key];
      const examBlocksAi = key === 'ai' && settings.exam;
      const schoolOverrides = !!selectedClass && (
       key === 'exam' && config.school.exam ||
       key === 'ai' && !config.school.ai
      );
      const disabled = busy || loading || examBlocksAi || schoolOverrides;
      const inputId = `settings-switch-${key}`;
      const cardState = disabled
       ? ' is-disabled'
       : checked
        ? (key === 'exam' ? ' is-exam-active' : ' is-ai-active')
        : '';
      return (
       <div key={key} className={'config-switch-card' + cardState}>
        <div className="config-switch-main">
         <span className="config-switch-icon" aria-hidden="true">
          {key === 'exam' ? <ShieldAlert size={19}/> : <Sparkles size={19}/>}
         </span>
         <div className="config-switch-text">
          <label htmlFor={inputId}>{labels[key]}</label>
          <p>{descriptions[key]}</p>
          {(examBlocksAi || schoolOverrides) && (
           <span className="config-switch-note">
            <Info size={13}/>
            {examBlocksAi
             ? 'AI tự tắt trong chế độ thi.'
             : key === 'exam'
              ? 'Toàn trường đang bật chế độ thi — tắt ở Toàn trường để chỉnh riêng từng lớp.'
              : 'Toàn trường đang tắt AI — bật ở Toàn trường để chỉnh riêng từng lớp.'}
           </span>
          )}
         </div>
        </div>
        <input
         id={inputId}
         role="switch"
         type="checkbox"
         className={'ui-switch ' + (key === 'exam' ? 'is-exam' : 'is-ai')}
         aria-label={labels[key]}
         checked={checked}
         disabled={disabled}
         onChange={e => void change(key, e.target.checked)}
        />
       </div>
      );
     })}
    </div>
   </div>
  )}
  {fields?.includes('exam') && <ExamSettings controlsOnly/>}
 </section>;
}
