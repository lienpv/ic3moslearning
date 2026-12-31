import { useCallback, useEffect, useMemo, useState } from 'react';
import { Eye, EyeOff, KeyRound, Loader2, Play, RefreshCw, Search, Sparkles, Square, Trash2 } from 'lucide-react';
import { Button } from '../../components/ui/button';
import type { UserSession } from '../../components/LoginPanel';
import type { SchoolRecord, TeacherClass } from '../../../../../packages/shared/src/teacherCatalog';
import { apiFetch } from '../../lib/api';
import { readTeacherPref, writeTeacherPref } from '../../lib/teacherPrefs';
import SettingsPage from './SettingsPage';
import './settings-ai.css';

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
  minIntervalMs?: number;
  keyConfig?: AiKeyConfig;
}

interface AiStepResponse {
  state: 'running' | 'paused' | 'done';
  done: number;
  total: number;
  pausedReason: 'quota' | 'busy' | 'error' | 'stopped' | null;
  lastError: string | null;
  used?: number;
  limit?: number;
  minIntervalMs?: number;
  step?: { processed?: boolean; saved?: boolean; kind?: string; reason?: string; waitMs?: number };
}

const NEXT_STEP_KEY = 'ic3.ai.nextStepAt';
function readNextStepAt(): number {
  try { return Number(localStorage.getItem(NEXT_STEP_KEY) || '0') || 0; } catch { return 0; }
}
function writeNextStepAt(ts: number): void {
  try { localStorage.setItem(NEXT_STEP_KEY, String(ts)); } catch {}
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

function pauseBadge(reason: string | null | undefined): string {
  if (reason === 'quota') return 'Hết hạn mức hôm nay';
  if (reason === 'busy') return 'Gemini quá tải';
  if (reason === 'stopped') return 'Đã dừng';
  return 'Tạm dừng do lỗi';
}

export default function AiPage({
  user,
  schools = [],
  classes,
  storageKey
}: {
  user?: UserSession;
  schools?: SchoolRecord[];
  classes?: TeacherClass[];
  storageKey?: string;
} = {}) {
  const [settings, setSettings] = useState<AiSettings | null>(null);
  const [topics, setTopics] = useState<AiTopicRow[]>([]);
  const [grade, setGrade] = useState(() => {
    const saved = readTeacherPref(storageKey, 'ai.grade');
    return saved === '3' || saved === '4' || saved === '5' ? saved : '';
  });
  const [statusFilter, setStatusFilter] = useState<'all' | 'incomplete' | 'done'>('all');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [personalInput, setPersonalInput] = useState('');
  const [globalInput, setGlobalInput] = useState('');
  const [showPersonal, setShowPersonal] = useState(false);
  const [showGlobal, setShowGlobal] = useState(false);
  const [keyBusyScope, setKeyBusyScope] = useState<'personal' | 'global' | null>(null);
  const [testingKey, setTestingKey] = useState(false);
  const [keyNotice, setKeyNotice] = useState('');
  const [keyError, setKeyError] = useState('');

  const keyConfig = settings?.keyConfig;
  const isAdmin = keyConfig?.isAdmin ?? user?.role === 'admin';

  async function testActiveKey() {
    setTestingKey(true);
    setKeyError('');
    setKeyNotice('');
    try {
      const res = await apiFetch<{ ok: boolean; endpoint?: string; model?: string; error?: string }>('/api/teacher/ai/key/test', {
        method: 'POST',
        body: '{}'
      });
      const label = res.endpoint === 'vertex-express' ? 'Vertex AI Express' : 'Google AI Studio';
      setKeyNotice(`Kết nối Gemini thành công (${label} · ${res.model || 'gemini-2.5-flash'}).`);
    } catch (e) {
      setKeyError(e instanceof Error ? e.message : 'Chưa kiểm tra được kết nối Gemini.');
    } finally {
      setTestingKey(false);
    }
  }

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
  const stepIntervalMs = Math.max(13000, settings?.minIntervalMs || 15000);
  useEffect(() => {
    if (!runningTopic) return;
    let active = true;
    let timer: number | undefined;
    let consecutiveErrors = 0;

    const schedule = (delayMs: number) => {
      if (!active) return;
      const safeDelay = Math.max(1000, delayMs);
      timer = window.setTimeout(() => void tick(), safeDelay);
    };

    const tick = async () => {
      if (!active) return;
      const waitCrossTab = readNextStepAt() - Date.now();
      if (waitCrossTab > 500) {
        schedule(Math.min(waitCrossTab, 65000));
        return;
      }
      try {
        const res = await apiFetch<AiStepResponse>(
          `/api/teacher/ai/runs/${encodeURIComponent(runningTopic.id)}/step`,
          { method: 'POST', body: '{}' }
        );
        if (!active) return;
        consecutiveErrors = 0;
        setTopics(prev => prev.map(row => row.id === runningTopic.id ? {
          ...row,
          done: res.done,
          total: res.total,
          run: { state: res.state, pausedReason: res.pausedReason, lastError: res.lastError }
        } : row));
        if (typeof res.used === 'number' && typeof res.limit === 'number') {
          setSettings(prev => prev ? {
            ...prev,
            used: res.used!,
            limit: res.limit!,
            ...(typeof res.minIntervalMs === 'number' ? { minIntervalMs: res.minIntervalMs } : {})
          } : prev);
        }
        if (res.step?.processed && res.step?.saved === true) {
          setError('');
        } else if (res.step?.processed && res.step?.saved === false && res.step?.reason) {
          setError(res.step.reason);
        } else if (res.state === 'paused' && res.lastError) {
          setError(res.lastError);
        }
        if (res.state !== 'running') return;
        const step = res.step;
        const baseInterval = Math.max(13000, res.minIntervalMs || stepIntervalMs);
        let delay = baseInterval;
        if (step?.reason === 'cooldown') delay = Math.max(2000, step.waitMs ?? baseInterval);
        else if (step?.reason === 'busy_step') delay = Math.max(3000, step.waitMs ?? 3000);
        else if (step?.kind === 'busy') delay = 65000;
        else if (step?.kind === 'rate') delay = 35000;
        else if (step?.reason === 'waiting') delay = 15000;
        else if (step?.reason === 'already_done') delay = 1500;
        writeNextStepAt(Date.now() + delay);
        schedule(delay);
      } catch (e) {
        if (!active) return;
        consecutiveErrors++;
        if (consecutiveErrors >= 3) {
          setError(e instanceof Error ? e.message : 'Tạm dừng gọi tạo lời giải do lỗi kết nối.');
          return;
        }
        schedule(20000);
      }
    };

    const initialWait = Math.max(200, readNextStepAt() - Date.now());
    schedule(Math.min(initialWait, stepIntervalMs));
    return () => {
      active = false;
      if (timer !== undefined) window.clearTimeout(timer);
    };
  }, [runningTopic?.id, stepIntervalMs]);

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

  const visibleTopics = useMemo(() => {
    const q = search.trim().toLocaleLowerCase('vi');
    return topics.filter(row => {
      const completed = row.total > 0 && row.done >= row.total;
      if (statusFilter === 'done' && !completed) return false;
      if (statusFilter === 'incomplete' && completed) return false;
      if (!q) return true;
      return `${row.subject} ${row.title}`.toLocaleLowerCase('vi').includes(q);
    });
  }, [topics, search, statusFilter]);

  const used = settings?.used ?? 0;
  const limit = Math.max(1, settings?.limit ?? 18);
  const quotaPct = Math.min(100, Math.round((used / limit) * 100));
  const activeSource = keyConfig?.activeSource;

  return (
    <div className="ai-page-stack">
      <SettingsPage fields={['ai']} schools={schools} classes={classes} storageKey={storageKey} />

      <section className="config-card" aria-label="Cấu hình Gemini API Key">
        <div className="config-card-head">
          <div>
            <p className="config-card-eyebrow is-ai">CẤU HÌNH GEMINI API KEY</p>
            <h2 className="config-card-title">
              <KeyRound size={19} />
              <span>Khóa kết nối Google Gemini</span>
            </h2>
            <p className="config-card-subtitle">
              Lấy API key miễn phí tại{' '}
              <a className="ai-studio-link" href="https://aistudio.google.com/apikey" target="_blank" rel="noreferrer">
                Google AI Studio ↗
              </a>. Hỗ trợ cả key Google AI Studio (<code>AIza...</code>) và Vertex AI Express (<code>AQ....</code>). Key được mã hóa trước khi lưu.
            </p>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={!keyConfig || activeSource === 'none' || keyBusyScope !== null || testingKey}
              onClick={() => void testActiveKey()}
            >
              {testingKey ? <Loader2 size={14} className="spinning" /> : <Sparkles size={14} />}
              {testingKey ? 'Đang kiểm tra…' : 'Kiểm tra key'}
            </Button>
            <span
              className={'config-status-pill ' + (!keyConfig || activeSource === 'none' ? 'is-exam-on' : 'is-ai-on')}
              role="status"
            >
              <span className="pill-dot" aria-hidden="true" />
              {activeKeyLabel(activeSource)}
            </span>
          </div>
        </div>

        <div className="ai-priority-bar" aria-label="Thứ tự ưu tiên API key">
          <span>Thứ tự ưu tiên:</span>
          <span className={'ai-priority-step' + (activeSource === 'personal' ? ' is-active' : '')}>1. Key riêng</span>
          <span className="ai-priority-arrow" aria-hidden="true">→</span>
          <span className={'ai-priority-step' + (activeSource === 'global' ? ' is-active' : '')}>2. Key chung</span>
          <span className="ai-priority-arrow" aria-hidden="true">→</span>
          <span className={'ai-priority-step' + (activeSource === 'env' ? ' is-active' : '')}>3. Máy chủ</span>
        </div>

        {keyError && <p role="alert" className="form-error">{keyError}</p>}
        {keyNotice && <p role="status" className="ai-notice-ok">{keyNotice}</p>}

        <div className={'ai-keys-grid' + (isAdmin ? ' is-two-col' : '')}>
          <form
            className={'ai-key-card' + (activeSource === 'personal' ? ' is-active' : '')}
            onSubmit={e => {
              e.preventDefault();
              void saveKey('personal', personalInput.trim());
            }}
          >
            <div className="ai-key-card-head">
              <div className="ai-key-card-title">
                <b>Key riêng của bạn</b>
                <small>Ưu tiên cao nhất khi bạn bấm tạo lời giải.</small>
              </div>
              <span className={'ai-key-hint-chip' + (keyConfig?.personal.configured ? '' : ' is-empty')}>
                {keyConfig?.personal.configured ? `Đã lưu: ${keyConfig.personal.hint}` : 'Chưa thiết lập'}
              </span>
            </div>
            <div className="ai-key-input-row">
              <input
                type={showPersonal ? 'text' : 'password'}
                aria-label="Gemini API key riêng"
                autoComplete="off"
                placeholder="Dán AIza... hoặc AQ.... (10–256 ký tự)"
                value={personalInput}
                disabled={keyBusyScope !== null}
                onChange={e => setPersonalInput(e.target.value)}
              />
              <Button type="button" variant="outline" size="sm" aria-label={showPersonal ? 'Ẩn key riêng' : 'Hiện key riêng'} onClick={() => setShowPersonal(v => !v)}>
                {showPersonal ? <EyeOff size={15} /> : <Eye size={15} />}
              </Button>
            </div>
            <div className="ai-key-actions">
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
              className={'ai-key-card is-global' + (activeSource === 'global' ? ' is-active' : '')}
              onSubmit={e => {
                e.preventDefault();
                void saveKey('global', globalInput.trim());
              }}
            >
              <div className="ai-key-card-head">
                <div className="ai-key-card-title">
                  <b>Key chung cho toàn hệ thống</b>
                  <small>Dùng cho mọi giáo viên chưa nhập key riêng.</small>
                </div>
                <span className={'ai-key-hint-chip' + (keyConfig?.global.configured ? ' is-global' : ' is-empty')}>
                  {keyConfig?.global.configured ? `Đã lưu: ${keyConfig.global.hint}` : keyConfig?.envConfigured ? 'Đang dùng key môi trường' : 'Chưa thiết lập'}
                </span>
              </div>
              <div className="ai-key-input-row">
                <input
                  type={showGlobal ? 'text' : 'password'}
                  aria-label="Gemini API key chung"
                  autoComplete="off"
                  placeholder="Dán AIza... hoặc AQ.... dùng chung cho mọi giáo viên"
                  value={globalInput}
                  disabled={keyBusyScope !== null}
                  onChange={e => setGlobalInput(e.target.value)}
                />
                <Button type="button" variant="outline" size="sm" aria-label={showGlobal ? 'Ẩn key chung' : 'Hiện key chung'} onClick={() => setShowGlobal(v => !v)}>
                  {showGlobal ? <EyeOff size={15} /> : <Eye size={15} />}
                </Button>
              </div>
              <div className="ai-key-actions">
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

      <section className="config-card" aria-label="Quản lý lời giải AI">
        <div className="config-card-head">
          <div>
            <p className="config-card-eyebrow is-ai">SINH LỜI GIẢI AI (GEMINI)</p>
            <h2 className="config-card-title">
              <Sparkles size={19} />
              <span>{settings ? `Hôm nay đã dùng ${settings.used}/${settings.limit} lượt` : 'Quản lý tạo lời giải'}</span>
            </h2>
          </div>
          <Button size="sm" variant="outline" disabled={loading} onClick={() => void load()}>
            <RefreshCw size={15} />Tải lại
          </Button>
        </div>

        {settings && (
          <div className="ai-quota-bar">
            <div className="ai-quota-meta">
              <span>Hạn mức tạo lời giải hôm nay</span>
              <b>{used}/{limit} lượt ({quotaPct}%)</b>
            </div>
            <div className="ai-quota-track" aria-hidden="true">
              <div
                className={'ai-quota-fill' + (quotaPct >= 100 ? ' is-full' : quotaPct >= 80 ? ' is-warn' : '')}
                style={{ width: `${quotaPct}%` }}
              />
            </div>
          </div>
        )}

        {runningTopic && (
          <div className="ai-running-banner" role="status">
            <div className="ai-running-banner-copy">
              <Loader2 size={16} className="spinning" aria-hidden="true" />
              <span>
                Đang tự động tạo lời giải cho <b>{runningTopic.title}</b> ({runningTopic.done}/{runningTopic.total}).
                Tốc độ an toàn cho key miễn phí: giãn cách <b>~{Math.round(stepIntervalMs / 1000)} giây/câu</b> và tự dừng khi đạt hạn mức <b>{used}/{limit} lượt/ngày</b>.
                Giữ mở trang này để tiếp tục chạy hoặc bấm <b>Dừng</b>.
              </span>
            </div>
            <Button size="sm" variant="outline" disabled={busyId === runningTopic.id} onClick={() => void stopRun(runningTopic.id)}>
              <Square size={14} />Dừng
            </Button>
          </div>
        )}

        <div className="ai-topics-filters">
          <label className="config-scope-field ai-search-field">
            <span>Tìm kiếm</span>
            <span className="ai-search-box">
              <Search size={15} />
              <input
                aria-label="Tìm bộ đề AI"
                placeholder="Tìm bộ đề hoặc chủ đề…"
                value={search}
                onChange={e => setSearch(e.target.value)}
              />
            </span>
          </label>
          <label className="config-scope-field">
            <span>Khối</span>
            <select
              aria-label="Lọc khối AI"
              value={grade}
              onChange={e => {
                const next = e.target.value;
                setGrade(next);
                writeTeacherPref(storageKey, 'ai.grade', next);
              }}
            >
              <option value="">Tất cả</option>
              {[3, 4, 5].map(g => <option key={g} value={String(g)}>Khối {g}</option>)}
            </select>
          </label>
          <label className="config-scope-field">
            <span>Trạng thái</span>
            <select
              aria-label="Lọc trạng thái AI"
              value={statusFilter}
              onChange={e => setStatusFilter(e.target.value as 'all' | 'incomplete' | 'done')}
            >
              <option value="all">Tất cả</option>
              <option value="incomplete">Chưa hoàn tất</option>
              <option value="done">Hoàn tất</option>
            </select>
          </label>
        </div>

        {error && <p role="alert" className="form-error">{error}</p>}

        <div className="teacher-table-wrap">
          <table className="teacher-table ai-topics-table">
            <thead>
              <tr>
                <th>Bộ đề</th>
                <th>Khối</th>
                <th>Tiến độ</th>
                <th>Trạng thái</th>
                <th>Thao tác</th>
              </tr>
            </thead>
            <tbody>
              {visibleTopics.map(row => {
                const running = row.run?.state === 'running';
                const completed = row.total > 0 && row.done >= row.total;
                const pct = row.total > 0 ? Math.min(100, Math.round((row.done / row.total) * 100)) : 0;
                const statusText = running
                  ? 'Đang tạo lời giải…'
                  : row.run?.state === 'paused'
                    ? pauseBadge(row.run.pausedReason)
                    : completed
                      ? 'Hoàn tất'
                      : 'Chưa chạy';
                const errorDetail = row.run?.state === 'paused' && row.run.pausedReason !== 'stopped' ? row.run.lastError : null;
                return (
                  <tr key={row.id}>
                    <td className="ai-topic-col">
                      <small>{row.subject}</small>
                      <b>{row.title}</b>
                    </td>
                    <td>{row.grade}</td>
                    <td>
                      <div className="ai-progress-cell">
                        <b>{row.done}/{row.total}</b>
                        <span className="ai-mini-bar" aria-hidden="true">
                          <i className={completed ? '' : 'is-partial'} style={{ width: `${pct}%` }} />
                        </span>
                      </div>
                    </td>
                    <td>
                      <div className="ai-status-cell">
                        <span className={'teacher-state ' + (completed ? 'ready' : 'waiting')}>
                          {running && <Loader2 size={14} className="spinning" style={{ display: 'inline', marginRight: 5 }} />}
                          {statusText}
                        </span>
                        {errorDetail && (
                          <p className="ai-row-error" title={errorDetail}>{errorDetail}</p>
                        )}
                      </div>
                    </td>
                    <td className="ai-action-col">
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
              {!visibleTopics.length && (
                <tr><td colSpan={5} style={{ textAlign: 'center', color: '#64748b' }}>{loading ? 'Đang tải…' : 'Không có bộ đề phù hợp.'}</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
