import { useCallback, useEffect, useState } from 'react';
import { Loader2, Play, RefreshCw, Square } from 'lucide-react';
import { Button } from '../../components/ui/button';
import { apiFetch } from '../../lib/api';
import { readTeacherPref, writeTeacherPref } from '../../lib/teacherPrefs';
import SettingsPage from './SettingsPage';

interface AiSettings {
  enabled: boolean;
  examEnabled: boolean;
  used: number;
  limit: number;
}

interface AiTopicRow {
  id: string;
  grade: number;
  subject: string;
  title: string;
  kind: 'shared' | 'teacher';
  canRun: boolean;
  total: number;
  done: number;
  run: {
    state: 'running' | 'paused' | 'done';
    pausedReason: 'quota' | 'busy' | 'error' | 'stopped' | null;
    lastError: string | null;
  } | null;
}

function pauseLabel(reason: string | null | undefined, lastError: string | null | undefined): string {
  if (reason === 'quota') return 'Hết hạn mức hôm nay, mai bấm chạy tiếp';
  if (reason === 'busy') return 'Gemini đang quá tải, thử lại sau ít phút';
  if (reason === 'stopped') return 'Đã dừng';
  return lastError || 'Tạm dừng do lỗi.';
}

export default function AiPage({ storageKey }: { storageKey?: string } = {}) {
  const [settings, setSettings] = useState<AiSettings | null>(null);
  const [topics, setTopics] = useState<AiTopicRow[]>([]);
  const [grade, setGrade] = useState(() => {
    const saved = readTeacherPref(storageKey, 'ai.grade');
    return saved === '3' || saved === '4' || saved === '5' ? saved : '';
  });
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setError('');
    try {
      const [cfg, list] = await Promise.all([
        apiFetch<AiSettings>('/api/teacher/ai/settings'),
        apiFetch<AiTopicRow[]>('/api/teacher/ai/topics' + (grade ? '?khoi=' + grade : ''))
      ]);
      if (cfg && typeof cfg.used === 'number') setSettings(cfg);
      if (Array.isArray(list)) setTopics(list);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Chưa tải được trạng thái AI.');
    } finally {
      setLoading(false);
    }
  }, [grade]);

  useEffect(() => {
    void load();
  }, [load]);

  const runningTopic = topics.find(t => t.run?.state === 'running');
  useEffect(() => {
    if (!runningTopic) return;
    const timer = window.setInterval(() => {
      void apiFetch<{ state: 'running' | 'paused' | 'done'; done: number; total: number; pausedReason: AiTopicRow['run'] extends infer R ? R extends { pausedReason: infer P } ? P : never : never; lastError: string | null }>(
        `/api/teacher/ai/runs/${encodeURIComponent(runningTopic.id)}`
      ).then(status => {
        setTopics(prev => prev.map(row => row.id === runningTopic.id ? {
          ...row,
          done: status.done,
          total: status.total,
          run: { state: status.state, pausedReason: status.pausedReason, lastError: status.lastError }
        } : row));
      }).catch(() => {});
    }, 3000);
    return () => window.clearInterval(timer);
  }, [runningTopic?.id]);

  async function startRun(topicId: string) {
    setBusyId(topicId);
    setError('');
    try {
      const status = await apiFetch<{ state: 'running' | 'paused' | 'done'; done: number; total: number; pausedReason: 'quota' | 'busy' | 'error' | 'stopped' | null; lastError: string | null }>(
        '/api/teacher/ai/runs',
        { method: 'POST', body: JSON.stringify({ topicId }) }
      );
      setTopics(prev => prev.map(row => row.id === topicId ? {
        ...row,
        done: status.done,
        total: status.total,
        run: { state: status.state, pausedReason: status.pausedReason, lastError: status.lastError }
      } : row));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Chưa bắt đầu được lượt tạo lời giải.');
    } finally {
      setBusyId(null);
    }
  }

  async function stopRun(topicId: string) {
    setBusyId(topicId);
    setError('');
    try {
      const status = await apiFetch<{ state: 'running' | 'paused' | 'done'; done: number; total: number; pausedReason: 'quota' | 'busy' | 'error' | 'stopped' | null; lastError: string | null }>(
        `/api/teacher/ai/runs/${encodeURIComponent(topicId)}/stop`,
        { method: 'POST', body: '{}' }
      );
      setTopics(prev => prev.map(row => row.id === topicId ? {
        ...row,
        done: status.done,
        total: status.total,
        run: { state: status.state, pausedReason: status.pausedReason, lastError: status.lastError }
      } : row));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Chưa dừng được lượt chạy.');
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div style={{ display: 'grid', gap: 20 }}>
      <SettingsPage fields={['ai']} />
      <section className="dashboard-panel" aria-label="Quản lý lời giải AI">
        <div className="results-panel-head">
          <div>
            <p>SINH LỜI GIẢI AI (GEMINI)</p>
            <h2>
              {settings ? `Hôm nay đã dùng ${settings.used}/${settings.limit} lượt` : 'Quản lý tạo lời giải'}
            </h2>
          </div>
          <div style={{ display: 'flex', gap: 8, alignItems: 'flex-end' }}>
            <label style={{ display: 'grid', gap: 4, fontSize: 12.5, fontWeight: 500, color: '#4a5a73' }}>
              <span>Khối</span>
              <select
                aria-label="Lọc khối AI"
                value={grade}
                onChange={e => {
                  const next = e.target.value;
                  setGrade(next);
                  writeTeacherPref(storageKey, 'ai.grade', next);
                }}
                style={{ height: 38, borderRadius: 8, border: '1px solid #d6dfeb', padding: '0 10px', fontSize: 14, color: '#19283d', background: '#fff' }}
              >
                <option value="">Tất cả</option>
                {[3, 4, 5].map(g => <option key={g} value={String(g)}>Khối {g}</option>)}
              </select>
            </label>
            <Button size="sm" variant="outline" disabled={loading} onClick={() => void load()}>
              <RefreshCw size={15} />Tải lại
            </Button>
          </div>
        </div>
        {error && <p role="alert" className="form-error">{error}</p>}
        <div className="teacher-table-wrap">
          <table className="teacher-table">
            <thead>
              <tr>
                <th>Bộ đề</th>
                <th>Khối</th>
                <th>Đã có / Tổng</th>
                <th>Trạng thái</th>
                <th>Thao tác</th>
              </tr>
            </thead>
            <tbody>
              {topics.map(row => {
                const running = row.run?.state === 'running';
                const statusText = running
                  ? 'Đang tạo lời giải…'
                  : row.run?.state === 'paused'
                    ? pauseLabel(row.run.pausedReason, row.run.lastError)
                    : row.total > 0 && row.done >= row.total
                      ? 'Hoàn tất'
                      : 'Chưa chạy';
                return (
                  <tr key={row.id}>
                    <td>
                      <small>{row.subject}</small>
                      <b>{row.title}</b>
                    </td>
                    <td>{row.grade}</td>
                    <td><b>{row.done}/{row.total}</b></td>
                    <td>
                      <span className={'teacher-state ' + (row.total > 0 && row.done >= row.total ? 'ready' : 'waiting')}>
                        {running && <Loader2 size={14} className="spinning" style={{ display: 'inline', marginRight: 5 }} />}
                        {statusText}
                      </span>
                    </td>
                    <td>
                      {row.canRun ? (
                        running ? (
                          <Button size="sm" variant="outline" disabled={busyId === row.id} onClick={() => void stopRun(row.id)}>
                            <Square size={14} />Dừng
                          </Button>
                        ) : (
                          <Button size="sm" disabled={busyId === row.id || row.total === 0} onClick={() => void startRun(row.id)}>
                            <Play size={14} />Tạo lời giải
                          </Button>
                        )
                      ) : (
                        <small>Kho chung</small>
                      )}
                    </td>
                  </tr>
                );
              })}
              {!topics.length && (
                <tr><td colSpan={5} style={{ textAlign: 'center', color: '#64748b' }}>{loading ? 'Đang tải…' : 'Chưa có bộ đề.'}</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
