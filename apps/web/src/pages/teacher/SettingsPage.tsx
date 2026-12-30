import {useEffect, useMemo, useRef, useState} from 'react';
import {apiFetch} from '../../lib/api';
import {formatSuggestionHint, useAutoSuggestion} from '../../lib/useAutoClass';
import {readTeacherPref, writeTeacherPref} from '../../lib/teacherPrefs';
import {buildSchoolTree, type SchoolRecord, type TeacherClass} from '../../../../../packages/shared/src/teacherCatalog';
import ExamSettings from './ExamSettings';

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
 const isAutoSchool = assignableSchools.length > 1 && !manualSchool.current && !!suggestion?.schoolId && suggestion.schoolId === effectiveSchoolId;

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

 const selectedClass = config?.classes.find(row => row.id === scope);
 const settings = selectedClass?.effective ?? config?.school;
 return <section className="regular-page">
  {error && <div role="alert">{error} <button disabled={loading} onClick={() => {
   setError('');
   reload(value => value + 1);
  }}>Tải lại</button></div>}
  {loading && <p role="status">Đang tải cấu hình…</p>}
  {config && settings && <>
   <div className="settings-toolbar">
    {assignableSchools.length > 1 && (
     <label className="settings-scope-field">
      <span>Trường / Cơ sở{isAutoSchool && suggestion && <span className={'auto-class-badge' + (suggestion.status === 'upcoming' ? ' is-upcoming' : '')} title={formatSuggestionHint(suggestion)}>Theo TKB</span>}</span>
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
    <label className="settings-scope-field"><span>Phạm vi</span><select value={scope} disabled={busy || loading} onChange={e => setScope(e.target.value)}>
     <option value="">Toàn trường</option>
     {config.classes.map(row => <option key={row.id} value={row.id}>{row.name}</option>)}
    </select></label>
   </div>
   {(fields??Object.keys(labels) as Key[]).map(key => {
    const examBlocksAi = key === 'ai' && settings.exam;
    const schoolOverrides = !!selectedClass && (
     key === 'exam' && config.school.exam ||
     key === 'ai' && !config.school.ai
    );
    return <label key={key} className="settings-row">
     <input role="switch" type="checkbox"
      checked={key === 'ai' ? settings.ai && !settings.exam : settings[key]}
      disabled={busy || loading || examBlocksAi || schoolOverrides}
      onChange={e => void change(key, e.target.checked)}/>
     {labels[key]}
     {(examBlocksAi || schoolOverrides) && <small>
      {examBlocksAi ? 'AI tự tắt trong chế độ thi.' : 'Theo cấu hình toàn trường.'}
     </small>}
    </label>;
   })}
  </>}
  {fields?.includes('exam')&&<ExamSettings controlsOnly/>}
 </section>;
}
