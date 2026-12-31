import { useEffect, useRef, useState } from 'react';
import { Download, Printer } from 'lucide-react';
import { apiFetch } from '../lib/api';
import {
  formatClassOptionLabel,
  type TeacherClass,
  type TeacherStudent,
} from '../../../../packages/shared/src/teacherCatalog';
import { Button } from './ui/button';
import EditorDialog from '../pages/teacher/components/EditorDialog';
import './roster-dialog.css';

export type RosterBulkAction =
  | { kind: 'classes.delete'; classes: TeacherClass[] }
  | { kind: 'classes.reset-pin'; classes: TeacherClass[]; students: TeacherStudent[] }
  | { kind: 'students.reset-pin'; students: TeacherStudent[] }
  | { kind: 'students.delete'; students: TeacherStudent[] };

interface PinRow {
  id: string;
  fullName: string;
  classId: string;
  pin: string;
}

interface FailureRow {
  label: string;
  reason: string;
}

export default function RosterBulkDialog({
  action,
  classes,
  onClose,
  onSaved,
}: {
  action: RosterBulkAction;
  classes: TeacherClass[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [progress, setProgress] = useState(0);
  const [successCount, setSuccessCount] = useState(0);
  const [failures, setFailures] = useState<FailureRow[]>([]);
  const [pins, setPins] = useState<PinRow[]>([]);
  const [secured, setSecured] = useState(false);
  const [downloadError, setDownloadError] = useState('');
  const [pinMode, setPinMode] = useState<'auto' | 'custom'>('auto');
  const [customPin, setCustomPin] = useState('');
  const requestIds = useRef(new Map<string, string>());

  const isPinReset =
    action.kind === 'students.reset-pin' || action.kind === 'classes.reset-pin';
  const items =
    action.kind === 'classes.delete' ? action.classes : action.students;
  const total = items.length;
  const validCustomPin = /^\d{4}$/.test(customPin);

  useEffect(() => {
    if (!pins.length || secured) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [pins.length, secured]);

  const titles: Record<RosterBulkAction['kind'], string> = {
    'classes.delete': 'Xóa lớp hàng loạt',
    'classes.reset-pin': 'Đặt lại PIN theo lớp',
    'students.reset-pin': 'Đặt lại PIN hàng loạt',
    'students.delete': 'Xóa học sinh hàng loạt',
  };

  const confirmLabels: Record<RosterBulkAction['kind'], string> = {
    'classes.delete': `Xác nhận xóa ${total} lớp`,
    'classes.reset-pin': `Xác nhận đặt lại PIN (${total} HS)`,
    'students.reset-pin': `Xác nhận đặt lại PIN (${total})`,
    'students.delete': `Xác nhận xóa ${total} học sinh`,
  };

  const descriptions: Record<RosterBulkAction['kind'], string> = {
    'classes.delete': `Xóa ${total} lớp đã chọn cùng danh sách học sinh trong lớp. Lớp đã có bài nộp hoặc điểm danh sẽ được giữ lại.`,
    'classes.reset-pin': `Đặt lại mã PIN cho ${total} học sinh thuộc ${action.kind === 'classes.reset-pin' ? action.classes.length : 0} lớp đã chọn. PIN cũ sẽ hết hiệu lực ngay.`,
    'students.reset-pin': `Cấp lại mã PIN mới cho ${total} học sinh đã chọn. PIN cũ sẽ hết hiệu lực ngay.`,
    'students.delete': `Xóa ${total} học sinh đã chọn. Hồ sơ đã có bài nộp hoặc điểm danh sẽ được giữ lại.`,
  };

  const previewNames =
    action.kind === 'classes.delete' || action.kind === 'classes.reset-pin'
      ? action.classes.map(c => formatClassOptionLabel(c, classes))
      : action.students.map(s => s.fullName);

  function close() {
    if (busy) return;
    if (
      pins.length &&
      !secured &&
      !window.confirm('Bạn chưa tải hoặc in file PIN mới. Đóng cửa sổ sẽ xóa bản PIN đang giữ tại đây. Tiếp tục?')
    ) {
      return;
    }
    onClose();
  }

  function requestIdFor(id: string) {
    let rid = requestIds.current.get(id);
    if (!rid) {
      rid = crypto.randomUUID();
      requestIds.current.set(id, rid);
    }
    return rid;
  }

  async function run() {
    if (busy || !total) return;
    if (isPinReset && pinMode === 'custom' && !validCustomPin) return;
    setBusy(true);
    setProgress(0);
    setSuccessCount(0);
    setFailures([]);
    const newPins: PinRow[] = [];
    const newFailures: FailureRow[] = [];
    let ok = 0;

    if (isPinReset) {
      const students = action.students;
      const CHUNK_SIZE = 4;
      const sharedPin = pinMode === 'custom' ? customPin : undefined;
      for (let start = 0; start < students.length; start += CHUNK_SIZE) {
        const chunk = students.slice(start, start + CHUNK_SIZE);
        const results = await Promise.all(
          chunk.map(async student => {
            try {
              const res = await apiFetch<{ pin: string }>(
                `/api/teacher/students/${encodeURIComponent(student.id)}/pin/reset`,
                {
                  method: 'POST',
                  body: JSON.stringify({
                    requestId: requestIdFor(student.id),
                    ...(sharedPin ? { pin: sharedPin } : {}),
                  }),
                },
              );
              return { ok: true as const, student, pin: res.pin };
            } catch (err) {
              return {
                ok: false as const,
                student,
                reason: err instanceof Error ? err.message : 'Không đặt lại được PIN.',
              };
            }
          }),
        );
        for (const r of results) {
          if (r.ok) {
            newPins.push({
              id: r.student.id,
              fullName: r.student.fullName,
              classId: r.student.classId,
              pin: r.pin,
            });
            ok++;
          } else {
            newFailures.push({
              label: r.student.fullName,
              reason: r.reason,
            });
          }
        }
        setProgress(Math.min(start + chunk.length, total));
        setSuccessCount(ok);
        setFailures([...newFailures]);
        if (newPins.length) setPins([...newPins]);
      }
      if (sharedPin) setSecured(true);
    } else {
      for (let i = 0; i < total; i++) {
        if (action.kind === 'classes.delete') {
          const cls = action.classes[i];
          try {
            await apiFetch(`/api/teacher/classes/${encodeURIComponent(cls.id)}`, {
              method: 'DELETE',
              body: JSON.stringify({ requestId: requestIdFor(cls.id) }),
            });
            ok++;
          } catch (err) {
            newFailures.push({
              label: formatClassOptionLabel(cls, classes),
              reason: err instanceof Error ? err.message : 'Không xóa được lớp.',
            });
          }
        } else if (action.kind === 'students.delete') {
          const student = action.students[i];
          try {
            await apiFetch(`/api/teacher/students/${encodeURIComponent(student.id)}`, {
              method: 'DELETE',
              body: JSON.stringify({ requestId: requestIdFor(student.id) }),
            });
            ok++;
          } catch (err) {
            newFailures.push({
              label: student.fullName,
              reason: err instanceof Error ? err.message : 'Không xóa được học sinh.',
            });
          }
        }
        setProgress(i + 1);
        setSuccessCount(ok);
        setFailures([...newFailures]);
      }
    }

    setBusy(false);
    setDone(true);
    if (ok > 0) onSaved();
  }

  async function downloadPins() {
    setBusy(true);
    setDownloadError('');
    try {
      const { default: write } = await import('write-excel-file/browser');
      const values = [
        ['Lớp', 'Họ và tên', 'PIN'],
        ...pins.map(p => [
          classes.find(c => c.id === p.classId)?.name || '',
          p.fullName,
          p.pin,
        ]),
      ];
      const blob = await write(
        values.map(row => row.map(value => ({ type: String, value, format: '@' }))),
        { sheet: 'PIN moi', columns: [{ width: 20 }, { width: 40 }, { width: 12 }] },
      ).toBlob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'IC3_PIN_moi.xlsx';
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setSecured(true);
    } catch {
      setDownloadError('Chưa tạo được file PIN. Giữ cửa sổ và thử lại.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <EditorDialog
      title={titles[action.kind]}
      alert={!done && (action.kind === 'classes.delete' || action.kind === 'students.delete')}
      busy={busy}
      onClose={close}
    >
      <div className="roster-form">
        {!done && (
          <>
            <p className="roster-confirm-text">{descriptions[action.kind]}</p>
            <ul className="roster-bulk-list">
              {previewNames.slice(0, 8).map((label, idx) => (
                <li key={idx}>{label}</li>
              ))}
              {previewNames.length > 8 && (
                <li>… và {previewNames.length - 8} mục khác</li>
              )}
            </ul>
            {isPinReset && (
              <fieldset className="pin-mode-group">
                <legend>Cách đặt mã PIN</legend>
                <div className={'pin-mode-card' + (pinMode === 'auto' ? ' is-selected' : '')}>
                  <label className="pin-mode-option">
                    <input
                      type="radio"
                      name="bulk-pin-mode"
                      checked={pinMode === 'auto'}
                      disabled={busy}
                      onChange={() => setPinMode('auto')}
                    />
                    <span>
                      <b>Sinh PIN ngẫu nhiên riêng từng học sinh</b>
                      <small>Mỗi em nhận một mã PIN 4 số khác nhau do hệ thống tạo.</small>
                    </span>
                  </label>
                </div>
                <div className={'pin-mode-card' + (pinMode === 'custom' ? ' is-selected' : '')}>
                  <label className="pin-mode-option">
                    <input
                      type="radio"
                      name="bulk-pin-mode"
                      checked={pinMode === 'custom'}
                      disabled={busy}
                      onChange={() => setPinMode('custom')}
                    />
                    <span>
                      <b>Thiết lập mã PIN chung</b>
                      <small>Tất cả học sinh được chọn sẽ dùng chung 1 mã PIN 4 số này.</small>
                    </span>
                  </label>
                  {pinMode === 'custom' && (
                    <div className="pin-custom-body">
                      <label className="pin-custom-field">
                        Mã PIN chung 4 số
                        <input
                          className="pin-custom-input"
                          aria-label="Mã PIN chung 4 số"
                          inputMode="numeric"
                          autoComplete="off"
                          maxLength={4}
                          placeholder="Ví dụ: 1234"
                          value={customPin}
                          disabled={busy}
                          onChange={e =>
                            setCustomPin(e.target.value.replace(/\D/g, '').slice(0, 4))
                          }
                        />
                      </label>
                      {customPin.length > 0 && customPin.length < 4 && (
                        <p className="roster-hint">Mã PIN cần nhập đủ 4 chữ số.</p>
                      )}
                    </div>
                  )}
                </div>
              </fieldset>
            )}
            {busy && (
              <p role="status">
                Đang xử lý {progress}/{total}…
              </p>
            )}
            <div className="roster-bulk-actions">
              <Button type="button" variant="outline" disabled={busy} onClick={close}>
                Hủy
              </Button>
              <Button
                type="button"
                disabled={busy || (isPinReset && pinMode === 'custom' && !validCustomPin)}
                onClick={() => void run()}
              >
                {busy ? 'Đang xử lý…' : confirmLabels[action.kind]}
              </Button>
            </div>
          </>
        )}

        {done && (
          <>
            <p role="status" className="roster-success">
              Hoàn tất: {successCount}/{total} mục thành công
              {failures.length > 0 ? `, ${failures.length} mục không thực hiện được.` : '.'}
            </p>
            {failures.length > 0 && (
              <div className="roster-bulk-errors" role="alert">
                <b>Các mục chưa thực hiện được:</b>
                <ul>
                  {failures.map((item, idx) => (
                    <li key={idx}>
                      <b>{item.label}:</b> {item.reason}
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {pins.length > 0 && (
              <section className="pin-result">
                {pinMode === 'custom' && (
                  <div className="pin-shared-banner" role="status">
                    <span>
                      Mã PIN chung đã áp dụng cho <b>{pins.length}</b> học sinh:
                    </span>
                    <span className="pin-value">{customPin}</span>
                  </div>
                )}
                <div className="pin-print-sheet">
                  <h3>PIN cho {pins.length} học sinh</h3>
                  <p>PIN chỉ hiển thị trong phiên này. Lưu/in và cấp riêng cho từng em.</p>
                  <table>
                    <thead>
                      <tr>
                        <th>Lớp</th>
                        <th>Họ và tên</th>
                        <th>PIN mới</th>
                      </tr>
                    </thead>
                    <tbody>
                      {pins.map(p => (
                        <tr key={p.id}>
                          <td>{classes.find(c => c.id === p.classId)?.name || ''}</td>
                          <td>{p.fullName}</td>
                          <td className="pin-value">{p.pin}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {downloadError && (
                  <p role="alert" className="form-error">
                    {downloadError}
                  </p>
                )}
                <div className="pin-actions">
                  <Button disabled={busy} onClick={() => void downloadPins()}>
                    <Download size={16} />
                    Tải PIN Excel
                  </Button>
                  <Button
                    variant="outline"
                    disabled={busy}
                    onClick={() => {
                      setSecured(true);
                      window.print();
                    }}
                  >
                    <Printer size={16} />
                    In PIN
                  </Button>
                </div>
              </section>
            )}
            <div className="roster-bulk-actions">
              <Button type="button" disabled={busy} onClick={close}>
                Đóng
              </Button>
            </div>
          </>
        )}
      </div>
    </EditorDialog>
  );
}
