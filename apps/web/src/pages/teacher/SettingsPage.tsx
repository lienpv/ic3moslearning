import {useEffect, useState} from 'react';
import {apiFetch} from '../../lib/api';
import ExamSettings from './ExamSettings';

type Key = 'exam' | 'ai';
type Flags = Record<Key, boolean>;
interface Configuration {
 school: Flags;
 classes: {id: string; name: string; preferences: Flags; effective: Flags}[];
}
const labels: Record<Key, string> = {
 exam: 'Chế độ thi',
 ai: 'Trợ giúp với AI'
};

export default function SettingsPage({fields}:{fields?:Key[]} = {}) {
 const [config, setConfig] = useState<Configuration | null>(null);
 const [scope, setScope] = useState('');
 const [busy, setBusy] = useState(false);
 const [loading, setLoading] = useState(true);
 const [error, setError] = useState('');
 const [revision, reload] = useState(0);

 useEffect(() => {
  let active = true;
  setLoading(true);
  apiFetch<Configuration>('/api/teacher/settings')
   .then(data => {if (active) setConfig(data);})
   .catch(e => {if (active) setError(e.message);})
   .finally(() => {if (active) setLoading(false);});
  return () => {active = false;};
 }, [revision]);

 async function change(key: Key, enabled: boolean) {
  setBusy(true);
  setError('');
  try {
   const updated = await apiFetch<Configuration>('/api/teacher/settings', {
    method: 'PUT',
    body: JSON.stringify({classId: scope || null, key, enabled})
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
