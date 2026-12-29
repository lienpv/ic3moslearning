import { useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, RefreshCw, Square, XCircle } from 'lucide-react';
import type { BankHistoryPreview, BankTest } from '../../../../../../packages/shared/src/questionBank';
import { ApiError } from '../../../lib/api';
import type { QuestionBankClient } from '../../../lib/questionBankClient';
import { Button } from '../../../components/ui/button';
import EditorDialog, { useEditorConfirm } from './EditorDialog';

const numericKeys = [
  'attempts',
  'activeAttempts',
  'submissions',
  'drafts',
  'versions',
  'reports',
  'students',
  'classes',
] as const;

type PreviewState = {
  status: 'loading' | 'ready' | 'empty' | 'error';
  preview?: BankHistoryPreview;
  error?: string;
};

type PurgeStatus = 'idle' | 'running' | 'done' | 'error' | 'stopped';

interface PurgeResult {
  status: PurgeStatus;
  message: string;
  retryable?: boolean;
}

export default function BankBulkHistoryDialog({
  tests,
  client,
  onClose,
  onSaved,
  onCompleted,
}: {
  tests: BankTest[];
  client: QuestionBankClient;
  onClose: (refresh?: boolean) => void;
  onSaved: (purgedIds: string[]) => void;
  onCompleted: (purgedIds: string[], totalPurged: number) => void;
}) {
  const { ask, confirmation } = useEditorConfirm();
  const [items] = useState<BankTest[]>(() => tests);
  const [previews, setPreviews] = useState<Record<string, PreviewState>>({});
  const [loadingPreviews, setLoadingPreviews] = useState(true);
  const [loadedCount, setLoadedCount] = useState(0);
  const [revision, setRevision] = useState(0);

  const [confirmed, setConfirmed] = useState(false);
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState<{ current: number; total: number; title: string } | null>(null);
  const [results, setResults] = useState<Record<string, PurgeResult>>({});
  const [error, setError] = useState('');

  const pendingRef = useRef<Record<string, { requestId: string; stateHash: string; confirm: true }>>({});
  const stopRef = useRef(false);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    let active = true;
    setLoadingPreviews(true);
    setLoadedCount(0);
    setConfirmed(false);
    setResults({});
    setError('');
    pendingRef.current = {};

    const initial: Record<string, PreviewState> = {};
    for (const item of items) {
      initial[item.id] = { status: 'loading' };
    }
    setPreviews(initial);

    void (async () => {
      const next: Record<string, PreviewState> = { ...initial };
      for (let i = 0; i < items.length; i++) {
        if (!active) break;
        const test = items[i];
        try {
          const value = await client.request<BankHistoryPreview>(
            '/tests/' + encodeURIComponent(test.id) + '/history',
            'GET',
          );
          if (
            value.topicId !== test.id ||
            typeof value.title !== 'string' ||
            !/^[a-f0-9]{64}$/.test(value.stateHash) ||
            numericKeys.some(key => !Number.isSafeInteger(value[key]) || value[key] < 0)
          ) {
            throw Error('Thống kê lịch sử chưa hợp lệ.');
          }
          const hasHistory =
            value.attempts + value.submissions + value.drafts + value.versions + value.reports > 0;
          next[test.id] = {
            status: hasHistory ? 'ready' : 'empty',
            preview: value,
          };
        } catch (err) {
          next[test.id] = {
            status: 'error',
            error: err instanceof Error ? err.message : 'Chưa đọc được lịch sử.',
          };
        }
        if (active) {
          setLoadedCount(i + 1);
          setPreviews({ ...next });
        }
      }
      if (active) setLoadingPreviews(false);
    })();

    return () => {
      active = false;
    };
  }, [client, items, revision]);

  const purgeable = useMemo(
    () => items.filter(t => previews[t.id]?.status === 'ready'),
    [items, previews],
  );

  const totals = useMemo(() => {
    let attempts = 0;
    let submissions = 0;
    let reports = 0;
    for (const test of purgeable) {
      const p = previews[test.id]?.preview;
      if (!p) continue;
      attempts += p.attempts;
      submissions += p.submissions;
      reports += p.reports;
    }
    return { attempts, submissions, reports };
  }, [purgeable, previews]);

  const summary = useMemo(() => {
    let done = 0;
    let failed = 0;
    let stopped = 0;
    for (const item of purgeable) {
      const st = results[item.id]?.status;
      if (st === 'done') done++;
      else if (st === 'error') failed++;
      else if (st === 'stopped') stopped++;
    }
    return { done, failed, stopped, total: done + failed + stopped };
  }, [purgeable, results]);

  const hasRun = summary.total > 0 || running;

  const retryIds = useMemo(
    () =>
      purgeable
        .filter(t => {
          const r = results[t.id];
          return r?.status === 'stopped' || (r?.status === 'error' && r.retryable);
        })
        .map(t => t.id),
    [purgeable, results],
  );

  const hasUncertainRetry = useMemo(
    () => purgeable.some(t => results[t.id]?.status === 'error' && results[t.id]?.retryable),
    [purgeable, results],
  );

  async function close() {
    if (running) return;
    if (hasUncertainRetry && !await ask('Chưa xác nhận kết quả xóa một số bộ đề. Đóng và tải lại để kiểm tra?')) {
      return;
    }
    onClose(hasUncertainRetry);
  }

  async function runPurge(targetIds: string[]) {
    if (running || loadingPreviews || !targetIds.length) return;
    const orderedIds = purgeable.map(t => t.id).filter(id => targetIds.includes(id));
    if (!orderedIds.length) return;

    setRunning(true);
    setError('');
    stopRef.current = false;

    const latestStatuses: Record<string, PurgeResult> = { ...results };
    for (const id of orderedIds) {
      latestStatuses[id] = { status: 'idle', message: 'Chờ xử lý' };
    }
    setResults({ ...latestStatuses });

    const purgedInRun: string[] = [];

    try {
      for (let i = 0; i < orderedIds.length; i++) {
        if (!mountedRef.current) break;
        const id = orderedIds[i];
        const test = items.find(t => t.id === id);
        const preview = previews[id]?.preview;
        if (!test || !preview) continue;

        if (stopRef.current) {
          for (const remId of orderedIds.slice(i)) {
            latestStatuses[remId] = { status: 'stopped', message: 'Đã dừng theo yêu cầu' };
          }
          if (mountedRef.current) setResults({ ...latestStatuses });
          break;
        }

        if (mountedRef.current) {
          setProgress({ current: i + 1, total: orderedIds.length, title: test.title });
          latestStatuses[id] = { status: 'running', message: 'Đang xóa…' };
          setResults({ ...latestStatuses });
        }

        const payload = (pendingRef.current[id] ??= {
          requestId: crypto.randomUUID(),
          stateHash: preview.stateHash,
          confirm: true,
        });

        try {
          await client.write('/tests/' + encodeURIComponent(id) + '/history/purge', 'POST', payload);
          delete pendingRef.current[id];
          purgedInRun.push(id);
          latestStatuses[id] = { status: 'done', message: 'Đã xóa lịch sử' };
          if (mountedRef.current) setResults({ ...latestStatuses });
        } catch (err) {
          const unknown =
            !(err instanceof ApiError) || err.status === 0 || err.status >= 500 || err.status === 429;
          if (!unknown) delete pendingRef.current[id];
          const msg = err instanceof Error ? err.message : 'Chưa xóa được lịch sử.';
          latestStatuses[id] = { status: 'error', message: msg, retryable: unknown };

          const sessionExpired =
            (err instanceof ApiError && err.status === 401) || /đăng nhập lại|hết hạn/i.test(msg);

          if (sessionExpired) {
            for (const remId of orderedIds.slice(i + 1)) {
              latestStatuses[remId] = {
                status: 'stopped',
                message: 'Tạm dừng do hết phiên đăng nhập',
              };
            }
            if (mountedRef.current) {
              setError(msg);
              setResults({ ...latestStatuses });
            }
            break;
          }

          if (mountedRef.current) setResults({ ...latestStatuses });
        }
      }
    } finally {
      if (mountedRef.current) {
        setRunning(false);
        setProgress(null);
        const totalDone = purgeable.filter(t => latestStatuses[t.id]?.status === 'done').length;
        if (totalDone === purgeable.length && purgedInRun.length > 0) {
          onCompleted(purgedInRun, totalDone);
        } else if (purgedInRun.length > 0) {
          onSaved(purgedInRun);
        }
      }
    }
  }

  const progressPercent = progress ? Math.round((progress.current / progress.total) * 100) : 0;

  return (
    <EditorDialog
      title="Xóa lịch sử nhiều bộ đề"
      wide
      busy={running}
      onClose={() => void close()}
    >
      <div className="bank-availability-dialog">
        {loadingPreviews && (
          <p role="status" className="bank-availability-intro">
            Đang đọc thống kê lịch sử {loadedCount}/{items.length}…
          </p>
        )}

        {!loadingPreviews && purgeable.length > 0 && (
          <dl className="bank-history-counts bank-bulk-history-summary">
            <div>
              <dt>Bộ đề có lịch sử</dt>
              <dd>
                {purgeable.length}/{items.length}
              </dd>
            </div>
            <div>
              <dt>Lượt làm</dt>
              <dd>{totals.attempts}</dd>
            </div>
            <div>
              <dt>Bài nộp</dt>
              <dd>{totals.submissions}</dd>
            </div>
            <div>
              <dt>Báo hoàn thành</dt>
              <dd>{totals.reports}</dd>
            </div>
          </dl>
        )}

        {!loadingPreviews && purgeable.length > 0 && !hasRun && (
          <>
            <p className="bank-availability-intro">
              Không thể khôi phục dữ liệu sau khi xóa. Bộ đề và câu hỏi được giữ lại; các bộ đề bị
              xóa lịch sử sẽ tạm dừng luyện tập.
            </p>
            <label className="bank-history-confirm">
              <input
                type="checkbox"
                checked={confirmed}
                disabled={running}
                onChange={e => setConfirmed(e.target.checked)}
              />
              Tôi xác nhận xóa vĩnh viễn lịch sử của {purgeable.length} bộ đề có dữ liệu.
            </label>
          </>
        )}

        {!loadingPreviews && purgeable.length === 0 && (
          <p className="bank-availability-intro">
            Không có bộ đề nào trong danh sách đã chọn có lịch sử làm bài để xóa.
          </p>
        )}

        {error && (
          <p role="alert" className="form-error">
            {error}
          </p>
        )}

        {running && progress && (
          <div className="bank-availability-progress" role="status">
            <div className="bank-availability-progress-text">
              <span>
                Đang xóa {progress.current}/{progress.total}: <b>{progress.title}</b>
              </span>
              <span>{progressPercent}%</span>
            </div>
            <div className="bank-availability-bar" aria-hidden="true">
              <div className="bank-availability-bar-fill" style={{ width: `${progressPercent}%` }} />
            </div>
          </div>
        )}

        {summary.total > 0 && (
          <div className="bank-availability-summary" role="status">
            <span className="bank-availability-pill done">Thành công: {summary.done}</span>
            {summary.failed > 0 && (
              <span className="bank-availability-pill error">Không thể xóa: {summary.failed}</span>
            )}
            {summary.stopped > 0 && (
              <span className="bank-availability-pill stopped">Đã dừng: {summary.stopped}</span>
            )}
          </div>
        )}

        <ul className="bank-availability-list">
          {items.map(test => {
            const pState = previews[test.id];
            const rState = results[test.id];
            const rowStatus = rState?.status || (pState?.status === 'error' ? 'error' : 'idle');

            return (
              <li key={test.id} className={`bank-availability-row is-${rowStatus}`}>
                <div className="bank-availability-row-main">
                  <div className="bank-availability-meta">
                    <b>{test.title}</b>
                    <small>
                      Mã: {test.externalId || test.id} · Khối {test.grade}
                    </small>
                  </div>

                  {rState ? (
                    <span className={`bank-availability-status is-${rState.status}`}>
                      {rState.status === 'done' && <CheckCircle2 size={15} />}
                      {rState.status === 'error' && <XCircle size={15} />}
                      {rState.status === 'stopped' && <AlertTriangle size={15} />}
                      {rState.status === 'error' ? 'Lỗi' : rState.message}
                    </span>
                  ) : pState?.status === 'loading' ? (
                    <span className="bank-availability-status is-idle">Đang tải…</span>
                  ) : pState?.status === 'empty' ? (
                    <span className="bank-availability-status is-idle">Chưa có lịch sử</span>
                  ) : pState?.status === 'ready' && pState.preview ? (
                    <span className="bank-availability-status is-idle">
                      {pState.preview.attempts} lượt · {pState.preview.submissions} bài nộp ·{' '}
                      {pState.preview.students} HS
                    </span>
                  ) : pState?.status === 'error' ? (
                    <span className="bank-availability-status is-error">
                      <XCircle size={15} />
                      Lỗi đọc thống kê
                    </span>
                  ) : null}
                </div>

                {pState?.status === 'error' && pState.error && !rState && (
                  <div className="bank-availability-error-box">
                    <span className="bank-availability-error">{pState.error}</span>
                  </div>
                )}

                {rState?.status === 'error' && (
                  <div className="bank-availability-error-box">
                    <span className="bank-availability-error">{rState.message}</span>
                  </div>
                )}
              </li>
            );
          })}
        </ul>

        <footer className="question-form-actions">
          <Button
            type="button"
            variant="outline"
            disabled={running || loadingPreviews || hasUncertainRetry}
            onClick={() => setRevision(n => n + 1)}
          >
            Tải lại thống kê
          </Button>
          {!hasRun && (
            <>
              <Button type="button" variant="outline" disabled={running} onClick={() => void close()}>
                Hủy
              </Button>
              <Button
                type="button"
                disabled={loadingPreviews || running || !purgeable.length || !confirmed}
                onClick={() => void runPurge(purgeable.map(t => t.id))}
              >
                Xóa lịch sử ({purgeable.length})
              </Button>
            </>
          )}
          {running && (
            <Button type="button" variant="outline" onClick={() => { stopRef.current = true; }}>
              <Square size={14} />
              Dừng lại
            </Button>
          )}
          {!running && hasRun && (
            <>
              {retryIds.length > 0 && (
                <Button type="button" variant="outline" onClick={() => void runPurge(retryIds)}>
                  <RefreshCw size={15} />
                  Thử lại {retryIds.length} bộ đề
                </Button>
              )}
              <Button type="button" onClick={() => void close()}>
                Đóng
              </Button>
            </>
          )}
        </footer>
      </div>
      {confirmation}
    </EditorDialog>
  );
}
