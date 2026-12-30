import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  RefreshCw,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { apiFetch } from '../../lib/api';
import type { UserSession } from '../../components/LoginPanel';
import { Button } from '../../components/ui/button';
import EditorDialog from './components/EditorDialog';
import './users.css';
import './database.css';

export type ResetTargetKey =
  | 'submissions_attempts'
  | 'assignments'
  | 'attendance'
  | 'schedule_stats'
  | 'ai_data'
  | 'sessions_logs'
  | 'students_classes'
  | 'question_bank'
  | 'teachers'
  | 'schools_extra';

type DatabaseSummary = Record<ResetTargetKey, { total: number } & Record<string, number>>;

interface ResetResponse {
  ok: boolean;
  appliedTargets: ResetTargetKey[];
  deleted: Record<ResetTargetKey, number>;
  skippedSchools: number;
  summary: DatabaseSummary;
}

interface TargetDef {
  key: ResetTargetKey;
  group: 'test' | 'temp' | 'master';
  label: string;
  description: string;
  danger?: boolean;
  detail?: (entry: Record<string, number>) => string;
}

const TARGET_DEFS: TargetDef[] = [
  {
    key: 'submissions_attempts',
    group: 'test',
    label: 'Dữ liệu làm bài của học sinh',
    description: 'Bài nộp, lượt làm, bản nháp, log vi phạm chế độ thi và báo cáo hoàn thành.',
    detail: e =>
      `${e.submissions || 0} bài nộp · ${e.attempts || 0} lượt làm · ${e.examLogs || 0} nhật ký thi`,
  },
  {
    key: 'assignments',
    group: 'test',
    label: 'Dữ liệu Giao bài',
    description: 'Danh sách nhiệm vụ giao bài theo ngày và bộ đếm nhiệm vụ.',
    detail: e => `${e.assignments || 0} nhiệm vụ · ${e.counters || 0} bộ đếm`,
  },
  {
    key: 'attendance',
    group: 'test',
    label: 'Dữ liệu Điểm danh',
    description: 'Các buổi điểm danh, dấu có mặt/vắng và biên lai ghi điểm danh.',
    detail: e => `${e.sessions || 0} buổi · ${e.marks || 0} dấu điểm danh`,
  },
  {
    key: 'schedule_stats',
    group: 'test',
    label: 'Dữ liệu Lịch biểu & Thống kê',
    description: 'Thời khóa biểu, khung giờ học và ghi chú sĩ số.',
    detail: e =>
      `${e.timetables || 0} TKB · ${e.periodTimes || 0} khung giờ · ${e.headcountNotes || 0} ghi chú`,
  },
  {
    key: 'ai_data',
    group: 'temp',
    label: 'Dữ liệu AI',
    description: 'Lời giải AI đã tạo, hàng đợi tác vụ AI và thống kê lượt gọi AI.',
    detail: e => `${e.explanations || 0} lời giải · ${e.jobs || 0} tác vụ · ${e.usage || 0} ngày dùng`,
  },
  {
    key: 'sessions_logs',
    group: 'temp',
    label: 'Phiên đăng nhập & Nhật ký tạm',
    description: 'Phiên đăng nhập khác (giữ nguyên phiên hiện tại của bạn), đếm thử sai, biên lai import.',
    detail: e =>
      `${e.otherSessions || 0} phiên khác · ${e.loginAttempts || 0} lượt thử · ${(e.importReceipts || 0) + (e.contentReceipts || 0)} biên lai`,
  },
  {
    key: 'students_classes',
    group: 'master',
    label: 'Học sinh & Lớp học',
    description: 'Xóa toàn bộ lớp học, danh sách học sinh, giai đoạn học và phân công GV theo lớp.',
    danger: true,
    detail: e => `${e.classes || 0} lớp · ${e.students || 0} học sinh`,
  },
  {
    key: 'question_bank',
    group: 'master',
    label: 'Ngân hàng đề',
    description: 'Xóa toàn bộ chương trình, chủ đề, bộ đề và câu hỏi (bao gồm cả bộ đề chung).',
    danger: true,
    detail: e =>
      `${e.programs || 0} chương trình · ${e.subjects || 0} chủ đề · ${e.topics || 0} bộ đề · ${e.questions || 0} câu`,
  },
  {
    key: 'teachers',
    group: 'master',
    label: 'Tài khoản Giáo viên / Manager',
    description: 'Xóa các tài khoản giáo viên và manager (luôn giữ lại tài khoản Admin).',
    danger: true,
    detail: e => `${e.teachers || 0} giáo viên · ${e.managers || 0} manager`,
  },
  {
    key: 'schools_extra',
    group: 'master',
    label: 'Trường / Chi nhánh phụ',
    description: 'Xóa các trường/phân hiệu thử nghiệm (luôn giữ lại trường gốc của Admin; bỏ qua trường còn lớp/GV).',
    danger: true,
    detail: e => `${e.extraSchools || 0} trường/phân hiệu phụ`,
  },
];

const TEST_PRESET_KEYS: ResetTargetKey[] = [
  'submissions_attempts',
  'assignments',
  'attendance',
  'schedule_stats',
  'ai_data',
  'sessions_logs',
];

function computeImplied(selected: Set<ResetTargetKey>): Set<ResetTargetKey> {
  const implied = new Set<ResetTargetKey>();
  if (selected.has('students_classes')) {
    implied.add('submissions_attempts');
    implied.add('assignments');
    implied.add('attendance');
  }
  if (selected.has('question_bank')) {
    implied.add('submissions_attempts');
    implied.add('assignments');
    implied.add('ai_data');
  }
  return implied;
}

export default function DatabasePage({
  user,
  onChanged,
}: {
  user: UserSession;
  onChanged?: () => void;
}) {
  const isAdmin = user.role === 'admin';
  const [summary, setSummary] = useState<DatabaseSummary | null>(null);
  const [loading, setLoading] = useState(isAdmin);
  const [error, setError] = useState('');
  const [selected, setSelected] = useState<Set<ResetTargetKey>>(() => new Set());

  const [confirmOpen, setConfirmOpen] = useState(false);
  const [confirmText, setConfirmText] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<ResetResponse | null>(null);

  const load = useCallback(async () => {
    if (!isAdmin) return;
    setLoading(true);
    setError('');
    try {
      const data = await apiFetch<DatabaseSummary>('/api/teacher/admin/database/summary');
      setSummary(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Chưa tải được thống kê cơ sở dữ liệu.');
    } finally {
      setLoading(false);
    }
  }, [isAdmin]);

  useEffect(() => {
    void load();
  }, [load]);

  const implied = useMemo(() => computeImplied(selected), [selected]);
  const effectiveKeys = useMemo(() => {
    const all = new Set<ResetTargetKey>(selected);
    for (const k of implied) all.add(k);
    return TARGET_DEFS.map(d => d.key).filter(k => all.has(k));
  }, [selected, implied]);

  if (!isAdmin) {
    return (
      <section className="db-page">
        <div className="users-denied" role="status">
          Chức năng quản trị &amp; reset cơ sở dữ liệu chỉ dành cho Quản trị (Admin).
        </div>
      </section>
    );
  }

  function toggleKey(key: ResetTargetKey) {
    if (implied.has(key)) return;
    setResult(null);
    setSelected(cur => {
      const next = new Set(cur);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  function selectPreset() {
    setResult(null);
    setSelected(new Set(TEST_PRESET_KEYS));
  }

  function selectAll() {
    setResult(null);
    setSelected(new Set(TARGET_DEFS.map(d => d.key)));
  }

  function clearSelection() {
    setResult(null);
    setSelected(new Set());
  }

  async function executeReset(e: React.FormEvent) {
    e.preventDefault();
    if (busy || !effectiveKeys.length || confirmText.trim() !== 'RESET') return;
    setBusy(true);
    setError('');
    try {
      const res = await apiFetch<ResetResponse>('/api/teacher/admin/database/reset', {
        method: 'POST',
        body: JSON.stringify({
          targets: effectiveKeys,
          confirm: 'RESET',
        }),
      });
      setConfirmOpen(false);
      setConfirmText('');
      setSelected(new Set());
      setSummary(res.summary);
      setResult(res);
      onChanged?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Chưa reset được dữ liệu.');
    } finally {
      setBusy(false);
    }
  }

  const groups: { id: TargetDef['group']; title: string; danger?: boolean }[] = [
    { id: 'test', title: '1. Dữ liệu chạy thử / Hoạt động' },
    { id: 'temp', title: '2. Dữ liệu tạm & Hệ thống' },
    { id: 'master', title: '3. Danh mục & Học liệu (Cẩn trọng)', danger: true },
  ];

  return (
    <section className="db-page">
      <div className="db-toolbar">
        <div className="db-toolbar-left">
          <Button type="button" variant="outline" disabled={loading || busy} onClick={selectPreset}>
            Chọn dữ liệu chạy thử
          </Button>
          <Button type="button" variant="outline" disabled={loading || busy} onClick={selectAll}>
            Chọn tất cả
          </Button>
          <Button
            type="button"
            variant="ghost"
            disabled={loading || busy || !selected.size}
            onClick={clearSelection}
          >
            Bỏ chọn
          </Button>
        </div>
        <div className="db-toolbar-right">
          <Button
            type="button"
            variant="outline"
            disabled={loading || busy}
            onClick={() => void load()}
          >
            <RefreshCw size={15} />
            Tải lại
          </Button>
          <Button
            type="button"
            className="db-danger-btn"
            disabled={loading || busy || !effectiveKeys.length}
            onClick={() => {
              setConfirmText('');
              setError('');
              setConfirmOpen(true);
            }}
          >
            <Trash2 size={15} />
            {effectiveKeys.length
              ? `Reset dữ liệu đã chọn (${effectiveKeys.length})`
              : 'Reset dữ liệu đã chọn'}
          </Button>
        </div>
      </div>

      <div className="db-safe-note">
        <ShieldCheck size={18} style={{ flexShrink: 0, marginTop: 2 }} />
        <div>
          Tài khoản <b>Admin</b> đang đăng nhập, phiên làm việc hiện tại và trường gốc của Admin{' '}
          <b>luôn được giữ lại</b>. Khi chọn xóa <i>Học sinh &amp; Lớp học</i> hoặc{' '}
          <i>Ngân hàng đề</i>, các dữ liệu phụ thuộc (bài nộp, giao bài, điểm danh, AI) sẽ tự động
          được chọn kèm để đảm bảo toàn vẹn khóa ngoại.
        </div>
      </div>

      {error && (
        <p role="alert" className="form-error">
          {error}
        </p>
      )}

      {result && (
        <div className="db-result-banner" role="status">
          <b>
            <CheckCircle2 size={16} style={{ verticalAlign: 'text-bottom', marginRight: 6 }} />
            Đã reset dữ liệu thành công!
          </b>
          <ul>
            {TARGET_DEFS.filter(d => result.appliedTargets.includes(d.key)).map(def => (
              <li key={def.key}>
                <b>{def.label}:</b> đã xóa {result.deleted[def.key] ?? 0} bản ghi
              </li>
            ))}
          </ul>
          {result.skippedSchools > 0 && (
            <span>
              Lưu ý: Đã giữ lại <b>{result.skippedSchools}</b> trường/phân hiệu phụ vì vẫn còn lớp
              học, giáo viên hoặc học liệu gắn với trường đó.
            </span>
          )}
        </div>
      )}

      {loading && !summary ? (
        <p role="status">Đang tải thống kê cơ sở dữ liệu…</p>
      ) : (
        groups.map(group => {
          const items = TARGET_DEFS.filter(d => d.group === group.id);
          return (
            <div key={group.id} className={`db-group ${group.danger ? 'is-danger' : ''}`}>
              <h2 className="db-group-title">{group.title}</h2>
              <div className="db-grid">
                {items.map(def => {
                  const isAuto = implied.has(def.key);
                  const isChecked = isAuto || selected.has(def.key);
                  const entry = summary?.[def.key];
                  const total = entry?.total ?? 0;
                  return (
                    <label
                      key={def.key}
                      className={`db-card ${def.danger ? 'is-danger' : ''} ${
                        isChecked ? 'is-selected' : ''
                      } ${isAuto ? 'is-auto' : ''}`}
                    >
                      <input
                        type="checkbox"
                        aria-label={def.label}
                        checked={isChecked}
                        disabled={isAuto || busy}
                        onChange={() => toggleKey(def.key)}
                      />
                      <span className="db-card-body">
                        <span className="db-card-head">
                          <b>{def.label}</b>
                          <span className={`db-count ${total === 0 ? 'is-zero' : ''}`}>
                            {total} bản ghi
                          </span>
                        </span>
                        <small>{def.description}</small>
                        {entry && def.detail && <small>{def.detail(entry)}</small>}
                        {isAuto && (
                          <span className="db-auto-badge">Tự động kèm theo (phụ thuộc)</span>
                        )}
                      </span>
                    </label>
                  );
                })}
              </div>
            </div>
          );
        })
      )}

      {confirmOpen && (
        <EditorDialog
          title="Xác nhận reset dữ liệu"
          alert
          busy={busy}
          onClose={() => !busy && setConfirmOpen(false)}
        >
          <form className="roster-form" onSubmit={e => void executeReset(e)}>
            <div className="db-confirm-warning">
              <AlertTriangle size={16} style={{ verticalAlign: 'text-bottom', marginRight: 6 }} />
              <b>Cảnh báo:</b> Thao tác này sẽ <b>xóa vĩnh viễn</b> các nhóm dữ liệu dưới đây và
              không thể hoàn tác!
            </div>
            <ul className="db-confirm-list">
              {TARGET_DEFS.filter(d => effectiveKeys.includes(d.key)).map(def => (
                <li key={def.key}>
                  <b>{def.label}</b> — {summary?.[def.key]?.total ?? 0} bản ghi
                  {implied.has(def.key) ? ' (tự động kèm theo)' : ''}
                </li>
              ))}
            </ul>
            <label>
              <span>
                Nhập chính xác chữ <b>RESET</b> để xác nhận:
              </span>
              <input
                aria-label="Xác nhận RESET"
                autoComplete="off"
                value={confirmText}
                disabled={busy}
                placeholder="RESET"
                onChange={e => setConfirmText(e.target.value)}
              />
            </label>
            {error && (
              <p role="alert" className="form-error">
                {error}
              </p>
            )}
            <div className="users-dialog-actions">
              <Button
                type="button"
                variant="outline"
                disabled={busy}
                onClick={() => setConfirmOpen(false)}
              >
                Hủy
              </Button>
              <Button
                type="submit"
                className="db-danger-btn"
                disabled={busy || confirmText.trim() !== 'RESET'}
              >
                {busy ? 'Đang reset…' : 'Xác nhận reset dữ liệu'}
              </Button>
            </div>
          </form>
        </EditorDialog>
      )}
    </section>
  );
}
