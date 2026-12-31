import { useCallback, useEffect, useState } from 'react';
import { Eye, EyeOff, KeyRound, Loader2, Play, RefreshCw, Square, Trash2 } from 'lucide-react';
import { Button } from '../../components/ui/button';
import type { UserSession } from '../../components/LoginPanel';
import { apiFetch } from '../../lib/api';
import { readTeacherPref, writeTeacherPref } from '../../lib/teacherPrefs';
import SettingsPage from './SettingsPage';

interface AiKeySlot {
  configured: boolean;
  hint: string | null;
  updatedAt: string | null;
}

interface AiKeyConfig {
  isAdmin: boolean;
  personal: AiKeySlot;
  global: AiKeySlot;
  envConfigured: boolean;
  activeSource: 'personal' | 'global' | 'env' | 'none';
}

interface AiSettings {
  enabled: boolean;
  examEnabled: boolean;
  used: number;
  limit: number;
  keyConfig?: AiKeyConfig;
}

function activeKeyLabel(source: AiKeyConfig['activeSource'] | undefined): string {
  if (source === 'personal') return 'Đang dùng: Key riêng của bạn';
  if (source === 'global') return 'Đang dùng: Key chung hệ thống';
  if (source === 'env') return 'Đang dùng: Key máy chủ';
  return 'Chưa có API key';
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

export default function AiPage({ user, storageKey }: { user?: UserSession; storageKey?: string } = {}) {
  const [settings, setSettings] = useState<AiSettings | null>(null);
  const [topics, setTopics] = useState<AiTopicRow[]>([]);
  const [grade, setGrade] = useState(() => {
    const saved = readTeacherPref(storageKey, 'ai.grade');
    return saved === '3' || saved === '4' || saved === '5' ? saved : '';
  });
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [personalInput, setPersonalInput] = useState('');
  const [globalInput, setGlobalInput] = useState('');
  const [showPersonal, setShowPersonal] = useState(false);
  const [showGlobal, setShowGlobal] = useState(false);
  const [keyBusyScope, setKeyBusyScope] = useState<'personal' | 'global' | null>(null);
  const [keyNotice, setKeyNotice] = useState('');
  const [keyError, setKeyError] = useState('');

  const keyConfig = settings?.keyConfig;
  const isAdmin = keyConfig?.isAdmin ?? user?.role === 'admin';

  async function saveKey(scope: 'personal' | 'global', apiKey: string | null) {
    setKeyBusyScope(scope);
    setKeyError('');
    setKeyNotice('');
    try {
      const updated = await apiFetch<AiKeyConfig>('/api/teacher/ai/key', {
        method: 'PUT',
        body: JSON.stringify({ scope, apiKey })
      });
      setSettings(prev => prev ? { ...prev, keyConfig: updated } : { enabled: false, examEnabled: false, used: 0, limit: 18, keyConfig: updated });
      if (scope === 'personal') {
        setPersonalInput('');
        setKeyNotice(apiKey ? 'Đã lưu Gemini API key riêng của bạn.' : 'Đã xóa Gemini API key riêng. Hệ thống sẽ dùng key chung (nếu có).');
      } else {
        setGlobalInput('');
        setKeyNotice(apiKey ? 'Đã lưu Gemini API key chung cho toàn hệ thống.' : 'Đã xóa Gemini API key chung.');
      }
    } catch (e) {
      setKeyError(e instanceof Error ? e.message : 'Chưa lưu được Gemini API key.');
    } finally {
      setKeyBusyScope(null);
    }
  }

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
      <section className="dashboard-panel" aria-label="Cấu hình Gemini API Key">
        <div className="results-panel-head">
          <div>
            <p>CẤU HÌNH GEMINI API KEY</p>
            <h2 style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <KeyRound size={18} />
              <span>Khóa kết nối Google Gemini</span>
            </h2>
          </div>
          <span
            className={'teacher-state ' + (!keyConfig || keyConfig.activeSource === 'none' ? 'waiting' : 'ready')}
            role="status"
          >
            {activeKeyLabel(keyConfig?.activeSource)}
          </span>
        </div>
        <p style={{ margin: '0 0 14px', fontSize: 13.5, color: '#4a5a73', lineHeight: 1.55 }}>
          Thứ tự ưu tiên: <b>Key riêng của bạn</b> → <b>Key chung hệ thống</b> → biến môi trường máy chủ.
          Lấy API key miễn phí tại{' '}
          <a href="https://aistudio.google.com/apikey" target="_blank" rel="noreferrer" style={{ color: '#0f766e', fontWeight: 600 }}>
            Google AI Studio ↗
          </a>. Key được mã hóa trước khi lưu vào cơ sở dữ liệu.
        </p>
        {keyError && <p role="alert" className="form-error">{keyError}</p>}
        {keyNotice && <p role="status" className="roster-success" style={{ margin: '0 0 12px' }}>{keyNotice}</p>}
        <div style={{ display: 'grid', gap: 14, gridTemplateColumns: isAdmin ? 'repeat(auto-fit, minmax(290px, 1fr))' : '1fr' }}>
          <form
            onSubmit={e => {
              e.preventDefault();
              void saveKey('personal', personalInput.trim());
            }}
            style={{ border: '1px solid #d6dfeb', borderRadius: 12, padding: 14, display: 'grid', gap: 10, background: '#fff' }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <b style={{ fontSize: 14, color: '#19283d' }}>Key riêng của bạn</b>
              <span style={{ fontSize: 12.5, color: keyConfig?.personal.configured ? '#0f766e' : '#64748b' }}>
                {keyConfig?.personal.configured ? `Đã lưu: ${keyConfig.personal.hint}` : 'Chưa thiết lập'}
              </span>
            </div>
            <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
              <input
                type={showPersonal ? 'text' : 'password'}
                aria-label="Gemini API key riêng"
                autoComplete="off"
                placeholder="Dán AIza... (10–256 ký tự)"
                value={personalInput}
                disabled={keyBusyScope !== null}
                onChange={e => setPersonalInput(e.target.value)}
                style={{ flex: 1, minWidth: 0, height: 38, borderRadius: 8, border: '1px solid #d6dfeb', padding: '0 10px', fontSize: 14, color: '#19283d', background: '#fff' }}
              />
              <Button type="button" variant="outline" size="sm" aria-label={showPersonal ? 'Ẩn key riêng' : 'Hiện key riêng'} onClick={() => setShowPersonal(v => !v)}>
                {showPersonal ? <EyeOff size={15} /> : <Eye size={15} />}
              </Button>
            </div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <Button type="submit" size="sm" disabled={keyBusyScope !== null || !personalInput.trim()}>
                {keyBusyScope === 'personal' ? 'Đang lưu…' : 'Lưu key riêng'}
              </Button>
              {keyConfig?.personal.configured && (
                <Button type="button" variant="outline" size="sm" disabled={keyBusyScope !== null} onClick={() => void saveKey('personal', null)}>
                  <Trash2 size={14} />Xóa key riêng
                </Button>
              )}
            </div>
          </form>

          {isAdmin && (
            <form
              onSubmit={e => {
                e.preventDefault();
                void saveKey('global', globalInput.trim());
              }}
              style={{ border: '1px solid #bfdbfe', borderRadius: 12, padding: 14, display: 'grid', gap: 10, background: '#f8fbff' }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <b style={{ fontSize: 14, color: '#19283d' }}>Key chung cho toàn hệ thống</b>
                <span style={{ fontSize: 12.5, color: keyConfig?.global.configured ? '#1d4ed8' : '#64748b' }}>
                  {keyConfig?.global.configured ? `Đã lưu: ${keyConfig.global.hint}` : keyConfig?.envConfigured ? 'Đang dùng key môi trường' : 'Chưa thiết lập'}
                </span>
              </div>
              <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                <input
                  type={showGlobal ? 'text' : 'password'}
                  aria-label="Gemini API key chung"
                  autoComplete="off"
                  placeholder="Dán AIza... dùng chung cho mọi giáo viên"
                  value={globalInput}
                  disabled={keyBusyScope !== null}
                  onChange={e => setGlobalInput(e.target.value)}
                  style={{ flex: 1, minWidth: 0, height: 38, borderRadius: 8, border: '1px solid #bfdbfe', padding: '0 10px', fontSize: 14, color: '#19283d', background: '#fff' }}
                />
                <Button type="button" variant="outline" size="sm" aria-label={showGlobal ? 'Ẩn key chung' : 'Hiện key chung'} onClick={() => setShowGlobal(v => !v)}>
                  {showGlobal ? <EyeOff size={15} /> : <Eye size={15} />}
                </Button>
              </div>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <Button type="submit" size="sm" disabled={keyBusyScope !== null || !globalInput.trim()}>
                  {keyBusyScope === 'global' ? 'Đang lưu…' : 'Lưu key chung'}
                </Button>
                {keyConfig?.global.configured && (
                  <Button type="button" variant="outline" size="sm" disabled={keyBusyScope !== null} onClick={() => void saveKey('global', null)}>
                    <Trash2 size={14} />Xóa key chung
                  </Button>
                )}
              </div>
            </form>
          )}
        </div>
      </section>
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
