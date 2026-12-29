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
  | { kind: 'classes.lock-attendance'; classes: TeacherClass[] }
  | { kind: 'classes.lock-pin'; classes: TeacherClass[] }
  | { kind: 'classes.delete'; classes: TeacherClass[] }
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
  const requestIds = useRef(new Map<string, string>());

  const isClassAction = action.kind.startsWith('classes.');
  const items = isClassAction
    ? (action as { classes: TeacherClass[] }).classes
    : (action as { students: TeacherStudent[] }).students;
  const total = items.length;

  useEffect(() => {
    if (!pins.length || secured) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [pins.length, secured]);

  const titles: Record<RosterBulkAction['kind'], string> = {
    'classes.lock-attendance': 'Khóa theo Điểm danh hàng loạt',
    'classes.lock-pin': 'Khóa theo PIN hàng loạt',
    'classes.delete': 'Xóa lớp hàng loạt',
    'students.reset-pin': 'Đặt lại PIN hàng loạt',
    'students.delete': 'Xóa học sinh hàng loạt',
  };

  const confirmLabels: Record<RosterBulkAction['kind'], string> = {
    'classes.lock-attendance': `Chuyển ${total} lớp sang Điểm danh`,
    'classes.lock-pin': `Chuyển ${total} lớp sang PIN`,
    'classes.delete': `Xác nhận xóa ${total} lớp`,
    'students.reset-pin': `Xác nhận đặt lại PIN (${total})`,
    'students.delete': `Xác nhận xóa ${total} học sinh`,
  };

  const descriptions: Record<RosterBulkAction['kind'], string> = {
    'classes.lock-attendance': `Sẽ bật chế độ Khóa theo Điểm danh cho ${total} lớp đã chọn (học sinh đăng nhập theo điểm danh, các phiên cũ đang mở sẽ bị thu hồi).`,
    'classes.lock-pin': `Sẽ chuyển ${total} lớp đã chọn sang chế độ Khóa theo PIN (học sinh đăng nhập bằng mã PIN 4 số).`,
    'classes.delete': `Xóa ${total} lớp đã chọn cùng danh sách học sinh trong lớp. Lớp đã có bài nộp hoặc điểm danh sẽ được giữ lại.`,
    'students.reset-pin': `Cấp lại mã PIN mới cho ${total} học sinh đã chọn. PIN cũ sẽ hết hiệu lực ngay.`,
    'students.delete': `Xóa ${total} học sinh đã chọn. Hồ sơ đã có bài nộp hoặc điểm danh sẽ được giữ lại.`,
  };

  const previewNames = isClassAction
    ? (action as { classes: TeacherClass[] }).classes.map(c => formatClassOptionLabel(c, classes))
    : (action as { students: TeacherStudent[] }).students.map(s => s.fullName);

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
    setBusy(true);
    setProgress(0);
    setSuccessCount(0);
    setFailures([]);
    const newPins: PinRow[] = [];
    const newFailures: FailureRow[] = [];
    let ok = 0;

    for (let i = 0; i < total; i++) {
      if (action.kind === 'classes.lock-attendance' || action.kind === 'classes.lock-pin') {
        const cls = action.classes[i];
        try {
          await apiFetch(`/api/teacher/classes/${encodeURIComponent(cls.id)}`, {
            method: 'PUT',
            body: JSON.stringify({
              locked: action.kind === 'classes.lock-attendance',
              requestId: requestIdFor(cls.id),
            }),
          });
          ok++;
        } catch (err) {
          newFailures.push({
            label: formatClassOptionLabel(cls, classes),
            reason: err instanceof Error ? err.message : 'Chưa cập nhật được lớp.',
          });
        }
      } else if (action.kind === 'classes.delete') {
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
      } else if (action.kind === 'students.reset-pin') {
        const student = action.students[i];
        try {
          const res = await apiFetch<{ pin: string }>(
            `/api/teacher/students/${encodeURIComponent(student.id)}/pin/reset`,
            {
              method: 'POST',
              body: JSON.stringify({ requestId: requestIdFor(student.id) }),
            },
          );
          newPins.push({
            id: student.id,
            fullName: student.fullName,
            classId: student.classId,
            pin: res.pin,
          });
          ok++;
        } catch (err) {
          newFailures.push({
            label: student.fullName,
            reason: err instanceof Error ? err.message : 'Không đặt lại được PIN.',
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
      if (newPins.length) setPins([...newPins]);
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
            {busy && (
              <p role="status">
                Đang xử lý {progress}/{total}…
              </p>
            )}
            <div className="roster-bulk-actions">
              <Button type="button" variant="outline" disabled={busy} onClick={close}>
                Hủy
              </Button>
              <Button type="button" disabled={busy} onClick={() => void run()}>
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
