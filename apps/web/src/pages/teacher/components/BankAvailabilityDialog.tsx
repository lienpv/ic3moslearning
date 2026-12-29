import { useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, RefreshCw, Square, XCircle } from 'lucide-react';
import type { BankTest } from '../../../../../../packages/shared/src/questionBank';
import { ApiError, apiFetch } from '../../../lib/api';
import { Button } from '../../../components/ui/button';
import EditorDialog from './EditorDialog';

type ItemStatus = 'idle' | 'running' | 'done' | 'error' | 'stopped';

interface ItemResult {
  status: ItemStatus;
  message: string;
}

export default function BankAvailabilityDialog({
  mode,
  tests,
  onClose,
  onSaved,
  onCompleted,
  onOpenTopic,
}: {
  mode: 'open' | 'close';
  tests: BankTest[];
  onClose: () => void;
  onSaved: (updatedIds: string[]) => void;
  onCompleted: (updatedIds: string[], totalUpdated: number) => void;
  onOpenTopic: (id: string) => void;
}) {
  const isOpen = mode === 'open';
  const [items] = useState<BankTest[]>(() => tests);
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState<{ current: number; total: number; title: string } | null>(null);
  const [results, setResults] = useState<Record<string, ItemResult>>({});
  const [error, setError] = useState('');
  const stopRef = useRef(false);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const summary = useMemo(() => {
    let done = 0;
    let failed = 0;
    let stopped = 0;
    for (const item of items) {
      const st = results[item.id]?.status;
      if (st === 'done') done++;
      else if (st === 'error') failed++;
      else if (st === 'stopped') stopped++;
    }
    return { done, failed, stopped, total: done + failed + stopped };
  }, [items, results]);

  const hasRun = summary.total > 0 || running;

  const retryIds = useMemo(
    () =>
      items
        .filter(t => {
          const st = results[t.id]?.status;
          return st === 'error' || st === 'stopped';
        })
        .map(t => t.id),
    [items, results],
  );

  async function runBatch(targetIds: string[]) {
    if (running || !targetIds.length) return;
    const orderedIds = items.map(t => t.id).filter(id => targetIds.includes(id));
    if (!orderedIds.length) return;

    setRunning(true);
    setError('');
    stopRef.current = false;

    const latestStatuses: Record<string, ItemResult> = { ...results };
    for (const id of orderedIds) {
      latestStatuses[id] = { status: 'idle', message: 'Chờ xử lý' };
    }
    setResults({ ...latestStatuses });

    const openedInRun: string[] = [];

    try {
      for (let i = 0; i < orderedIds.length; i++) {
        if (!mountedRef.current) break;
        const id = orderedIds[i];
        const test = items.find(t => t.id === id);
        if (!test) continue;

        if (stopRef.current) {
          for (const remId of orderedIds.slice(i)) {
            latestStatuses[remId] = { status: 'stopped', message: 'Đã dừng theo yêu cầu' };
          }
          if (mountedRef.current) setResults({ ...latestStatuses });
          break;
        }

        if (mountedRef.current) {
          setProgress({ current: i + 1, total: orderedIds.length, title: test.title });
          latestStatuses[id] = { status: 'running', message: isOpen ? 'Đang mở…' : 'Đang đóng…' };
          setResults({ ...latestStatuses });
        }

        try {
          await apiFetch('/api/teacher/topics/' + encodeURIComponent(test.id) + '/availability', {
            method: 'PUT',
            body: JSON.stringify({ ready: isOpen }),
          });
          openedInRun.push(test.id);
          latestStatuses[id] = { status: 'done', message: isOpen ? 'Đã mở luyện tập' : 'Đã đóng luyện tập' };
          if (mountedRef.current) setResults({ ...latestStatuses });
        } catch (err) {
          const msg =
            err instanceof Error
              ? err.message
              : isOpen
                ? 'Chưa mở được luyện tập.'
                : 'Chưa đóng được luyện tập.';
          latestStatuses[id] = { status: 'error', message: msg };
          const sessionExpired =
            (err instanceof ApiError && err.status === 401) || /đăng nhập lại|hết hạn/i.test(msg);

          if (sessionExpired) {
            for (const remId of orderedIds.slice(i + 1)) {
              latestStatuses[remId] = { status: 'stopped', message: 'Tạm dừng do hết phiên đăng nhập' };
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

        const totalDone = items.filter(t => latestStatuses[t.id]?.status === 'done').length;
        if (totalDone === items.length && openedInRun.length > 0) {
          onCompleted(openedInRun, totalDone);
        } else if (openedInRun.length > 0) {
          onSaved(openedInRun);
        }
      }
    }
  }

  const progressPercent = progress ? Math.round((progress.current / progress.total) * 100) : 0;

  return (
    <EditorDialog
      title={isOpen ? 'Mở luyện tập nhiều bộ đề' : 'Đóng luyện tập nhiều bộ đề'}
      wide
      busy={running}
      onClose={onClose}
    >
      <div className="bank-availability-dialog">
        <p className="bank-availability-intro">
          {isOpen
            ? `Đặt ${items.length} bộ đề đã chọn ở trạng thái sẵn sàng để giao nhiệm vụ cho học sinh?`
            : `Tạm dừng luyện tập ${items.length} bộ đề đã chọn? Học sinh sẽ không thể bắt đầu lượt mới cho đến khi bạn mở lại.`}
        </p>

        {error && (
          <p role="alert" className="form-error">
            {error}
          </p>
        )}

        {running && progress && (
          <div className="bank-availability-progress" role="status">
            <div className="bank-availability-progress-text">
              <span>
                {isOpen ? 'Đang mở' : 'Đang đóng'} {progress.current}/{progress.total}:{' '}
                <b>{progress.title}</b>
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
              <span className="bank-availability-pill error">
                {isOpen ? `Không thể mở: ${summary.failed}` : `Không thể đóng: ${summary.failed}`}
              </span>
            )}
            {summary.stopped > 0 && (
              <span className="bank-availability-pill stopped">Đã dừng: {summary.stopped}</span>
            )}
          </div>
        )}

        <ul className="bank-availability-list">
          {items.map(test => {
            const item = results[test.id];
            const status = item?.status || 'idle';
            return (
              <li key={test.id} className={`bank-availability-row is-${status}`}>
                <div className="bank-availability-row-main">
                  <div className="bank-availability-meta">
                    <b>{test.title}</b>
                    <small>
                      Mã: {test.externalId || test.id} · Khối {test.grade} · {test.questions} câu
                    </small>
                  </div>
                  {item && (
                    <span className={`bank-availability-status is-${status}`}>
                      {status === 'done' && <CheckCircle2 size={15} />}
                      {status === 'error' && <XCircle size={15} />}
                      {status === 'stopped' && <AlertTriangle size={15} />}
                      {item.message}
                    </span>
                  )}
                </div>

                {status === 'error' && item && (
                  <div className="bank-availability-error-box">
                    <span className="bank-availability-error">{item.message}</span>
                    {isOpen && (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={running}
                        onClick={() => onOpenTopic(test.id)}
                      >
                        Soạn câu hỏi
                      </Button>
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ul>

        <footer className="question-form-actions">
          {!hasRun && (
            <>
              <Button type="button" variant="outline" onClick={onClose}>
                Quay lại
              </Button>
              <Button type="button" onClick={() => void runBatch(items.map(t => t.id))}>
                {isOpen ? `Mở ${items.length} bộ đề` : `Đóng ${items.length} bộ đề`}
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
                <Button type="button" variant="outline" onClick={() => void runBatch(retryIds)}>
                  <RefreshCw size={15} />
                  Thử lại {retryIds.length} bộ đề
                </Button>
              )}
              <Button type="button" onClick={onClose}>
                Đóng
              </Button>
            </>
          )}
        </footer>
      </div>
    </EditorDialog>
  );
}
