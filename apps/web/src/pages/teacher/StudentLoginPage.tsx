import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  ChevronDown,
  ClipboardCheck,
  KeyRound,
  Search,
} from 'lucide-react';
import { sortClasses } from '../../../../../packages/shared/src/students';
import {
  buildSchoolTree,
  hasPermission,
  resolveLoginMode,
  type SchoolRecord,
  type StudentLoginMode,
  type TeacherClass,
  type TeacherStudent,
} from '../../../../../packages/shared/src/teacherCatalog';
import { apiFetch } from '../../lib/api';
import { useAutoSuggestion } from '../../lib/useAutoClass';
import { readTeacherPref, writeTeacherPref } from '../../lib/teacherPrefs';
import type { UserSession } from '../../components/LoginPanel';
import RosterBulkDialog from '../../components/RosterBulkDialog';
import { Button } from '../../components/ui/button';
import EditorDialog from './components/EditorDialog';
import './users.css';
import './student-login.css';

type PendingFree = {
  classIds: string[];
  label: string;
};

export default function StudentLoginPage({
  user,
  classes,
  students = [],
  schools,
  storageKey = '',
  onChanged,
}: {
  user: UserSession;
  classes: TeacherClass[];
  students?: TeacherStudent[];
  schools: SchoolRecord[];
  storageKey?: string;
  onChanged?: () => void;
}) {
  const canManage = user.role === 'admin' || hasPermission(user, 'manage_login');
  const [schoolFilter, setSchoolFilter] = useState(() =>
    storageKey ? readTeacherPref(storageKey, 'login.schoolId') || '' : '',
  );
  const [gradeFilter, setGradeFilter] = useState(() =>
    storageKey ? readTeacherPref(storageKey, 'login.grade') || '' : '',
  );
  const [modeFilter, setModeFilter] = useState(() =>
    storageKey ? readTeacherPref(storageKey, 'login.mode') || '' : '',
  );
  const [query, setQuery] = useState('');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [bulkOpen, setBulkOpen] = useState(false);
  const bulkRef = useRef<HTMLDivElement>(null);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const [confirmFree, setConfirmFree] = useState<PendingFree | null>(null);
  const [pinResetTarget, setPinResetTarget] = useState<{
    classes: TeacherClass[];
    students: TeacherStudent[];
  } | null>(null);
  const [schoolModalOpen, setSchoolModalOpen] = useState(false);
  const [targetSchoolId, setTargetSchoolId] = useState('__all__');
  const [targetMode, setTargetMode] = useState<StudentLoginMode>('attendance');

  useEffect(() => {
    if (!bulkOpen) return;
    const onPointer = (e: MouseEvent) => {
      if (bulkRef.current && !bulkRef.current.contains(e.target as Node)) setBulkOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setBulkOpen(false);
    };
    document.addEventListener('mousedown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [bulkOpen]);

  const schoolTree = useMemo(() => buildSchoolTree(schools), [schools]);
  const showSchoolColumn =
    schools.length > 1 ||
    new Set(classes.map(c => c.schoolId).filter(Boolean)).size > 1;
  const manualSchool = useRef(false);
  const suggestion = useAutoSuggestion(classes, undefined, { enabled: showSchoolColumn });
  useEffect(() => {
    if (!showSchoolColumn || manualSchool.current || !suggestion?.schoolId) return;
    if (schools.some(s => s.id === suggestion.schoolId)) setSchoolFilter(suggestion.schoolId);
  }, [showSchoolColumn, suggestion, schools]);
  const effectiveSchoolFilter =
    schoolFilter && schools.some(s => s.id === schoolFilter) ? schoolFilter : '';

  const visibleClasses = useMemo(() => {
    const needle = query.trim().toLocaleLowerCase('vi');
    return sortClasses(classes.filter(cls => {
      if (
        effectiveSchoolFilter &&
        cls.schoolId !== effectiveSchoolFilter &&
        cls.parentSchoolId !== effectiveSchoolFilter
      ) {
        return false;
      }
      if (gradeFilter && String(cls.grade) !== gradeFilter) return false;
      if (modeFilter && resolveLoginMode(cls) !== modeFilter) return false;
      if (needle) {
        const hay = `${cls.name} ${cls.schoolLabel || cls.schoolName || ''} ${cls.teacherName || ''}`.toLocaleLowerCase('vi');
        if (!hay.includes(needle)) return false;
      }
      return true;
    }));
  }, [classes, effectiveSchoolFilter, gradeFilter, modeFilter, query]);

  const selectedVisible = useMemo(
    () => visibleClasses.filter(c => selectedIds.includes(c.id)),
    [visibleClasses, selectedIds],
  );

  const selectedPinStudents = useMemo(() => {
    const classIdSet = new Set(selectedVisible.map(c => c.id));
    return students.filter(s => classIdSet.has(s.classId) && s.active !== false);
  }, [students, selectedVisible]);

  const counts = useMemo(() => {
    let attendance = 0;
    let pin = 0;
    let free = 0;
    for (const cls of classes) {
      const mode = resolveLoginMode(cls);
      if (mode === 'attendance') attendance++;
      else if (mode === 'pin') pin++;
      else free++;
    }
    return { attendance, pin, free };
  }, [classes]);

  if (!canManage) {
    return (
      <section className="student-login-page">
        <div className="users-denied" role="status">
          Bạn chưa được cấp quyền thay đổi chế độ đăng nhập học sinh. Liên hệ Quản trị (Admin) để được phân quyền.
        </div>
      </section>
    );
  }

  async function applyMode(classIds: string[], loginMode: StudentLoginMode, label: string) {
    if (!classIds.length || busy) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await apiFetch('/api/teacher/login-modes', {
        method: 'PUT',
        body: JSON.stringify({ classIds, loginMode }),
      });
      setConfirmFree(null);
      setSchoolModalOpen(false);
      setSelectedIds([]);
      const modeText =
        loginMode === 'attendance'
          ? 'Đăng nhập theo Điểm danh'
          : loginMode === 'pin'
            ? 'Đăng nhập theo mã PIN'
            : 'Đăng nhập tự do';
      setNotice(`Đã chuyển ${label} sang ${modeText}.`);
      onChanged?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Chưa cập nhật được chế độ đăng nhập.');
    } finally {
      setBusy(false);
    }
  }

  function requestModeChange(classIds: string[], loginMode: StudentLoginMode, label: string) {
    if (!classIds.length || busy) return;
    if (loginMode === 'free') {
      setConfirmFree({ classIds, label });
      return;
    }
    void applyMode(classIds, loginMode, label);
  }

  function submitSchoolApply(e: React.FormEvent) {
    e.preventDefault();
    const targetClasses =
      targetSchoolId === '__all__'
        ? classes
        : classes.filter(
            c => c.schoolId === targetSchoolId || c.parentSchoolId === targetSchoolId,
          );
    if (!targetClasses.length) {
      setError('Không có lớp nào thuộc phạm vi đã chọn.');
      return;
    }
    const ids = targetClasses.map(c => c.id);
    const schoolObj = schoolTree.find(s => s.id === targetSchoolId);
    const label =
      targetSchoolId === '__all__'
        ? `toàn bộ ${ids.length} lớp`
        : `${ids.length} lớp thuộc ${schoolObj?.name || 'trường đã chọn'}`;
    if (targetMode === 'free') {
      setSchoolModalOpen(false);
      setConfirmFree({ classIds: ids, label });
      return;
    }
    void applyMode(ids, targetMode, label);
  }

  return (
    <section className="student-login-page">
      <div className="users-toolbar">
        <div className="users-filters">
          {showSchoolColumn && (
            <label className="users-field">
              <span>Trường / Cơ sở</span>
              <select
                aria-label="Lọc theo trường hoặc cơ sở"
                value={effectiveSchoolFilter}
                onChange={e => {
                  manualSchool.current = true;
                  setSchoolFilter(e.target.value);
                  setSelectedIds([]);
                  if (storageKey) writeTeacherPref(storageKey, 'login.schoolId', e.target.value);
                }}
              >
                <option value="">Tất cả</option>
                {schoolTree.map(s => (
                  <option key={s.id} value={s.id}>
                    {s.isBranch ? `└ ${s.name}` : s.name}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label className="users-field">
            <span>Khối</span>
            <select
              aria-label="Lọc theo khối"
              value={gradeFilter}
              onChange={e => {
                setGradeFilter(e.target.value);
                setSelectedIds([]);
                if (storageKey) writeTeacherPref(storageKey, 'login.grade', e.target.value);
              }}
            >
              <option value="">Tất cả</option>
              {[3, 4, 5].map(g => (
                <option key={g} value={String(g)}>
                  Khối {g}
                </option>
              ))}
            </select>
          </label>
          <label className="users-field">
            <span>Chế độ đăng nhập</span>
            <select
              aria-label="Lọc theo chế độ đăng nhập"
              value={modeFilter}
              onChange={e => {
                setModeFilter(e.target.value);
                setSelectedIds([]);
                if (storageKey) writeTeacherPref(storageKey, 'login.mode', e.target.value);
              }}
            >
              <option value="">Tất cả</option>
              <option value="attendance">Theo Điểm danh</option>
              <option value="pin">Theo mã PIN</option>
              <option value="free">Tự do</option>
            </select>
          </label>
          <label className="users-field users-search-field">
            <span>Tìm kiếm</span>
            <span className="users-search-box">
              <Search size={15} />
              <input
                aria-label="Tìm lớp học"
                placeholder="Tên lớp, trường hoặc giáo viên…"
                value={query}
                onChange={e => {
                  setQuery(e.target.value);
                  setSelectedIds([]);
                }}
              />
            </span>
          </label>
        </div>
        <div className="users-toolbar-actions">
          <div className="teacher-bulk-menu" ref={bulkRef}>
            <Button
              type="button"
              variant="outline"
              className={'teacher-bulk-trigger' + (selectedVisible.length ? ' is-active' : '')}
              disabled={busy}
              aria-haspopup="menu"
              aria-expanded={bulkOpen}
              onClick={() => setBulkOpen(v => !v)}
            >
              {selectedVisible.length
                ? `Thao tác hàng loạt (${selectedVisible.length})`
                : 'Thao tác hàng loạt'}
              <ChevronDown size={15} />
            </Button>
            {bulkOpen && (
              <div className="teacher-bulk-dropdown" role="menu">
                {!selectedVisible.length && (
                  <div className="teacher-bulk-hint">Chọn lớp trong bảng để đổi chế độ</div>
                )}
                <button
                  type="button"
                  role="menuitem"
                  disabled={!selectedVisible.length}
                  onClick={() => {
                    setBulkOpen(false);
                    requestModeChange(
                      selectedVisible.map(c => c.id),
                      'attendance',
                      `${selectedVisible.length} lớp đã chọn`,
                    );
                  }}
                >
                  <ClipboardCheck size={15} />
                  <span>Đăng nhập theo Điểm danh</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  disabled={!selectedVisible.length}
                  onClick={() => {
                    setBulkOpen(false);
                    requestModeChange(
                      selectedVisible.map(c => c.id),
                      'pin',
                      `${selectedVisible.length} lớp đã chọn`,
                    );
                  }}
                >
                  <KeyRound size={15} />
                  <span>Đăng nhập theo mã PIN</span>
                </button>
                <div className="teacher-bulk-divider" />
                <button
                  type="button"
                  role="menuitem"
                  disabled={!selectedPinStudents.length}
                  onClick={() => {
                    setBulkOpen(false);
                    setPinResetTarget({
                      classes: selectedVisible,
                      students: selectedPinStudents,
                    });
                  }}
                >
                  <KeyRound size={15} />
                  <span>
                    {selectedVisible.length
                      ? `Đặt lại mã PIN (${selectedVisible.length} lớp · ${selectedPinStudents.length} HS)`
                      : 'Đặt lại mã PIN'}
                  </span>
                </button>
                <div className="teacher-bulk-divider" />
                <button
                  type="button"
                  role="menuitem"
                  className="is-danger"
                  disabled={!selectedVisible.length}
                  onClick={() => {
                    setBulkOpen(false);
                    requestModeChange(
                      selectedVisible.map(c => c.id),
                      'free',
                      `${selectedVisible.length} lớp đã chọn`,
                    );
                  }}
                >
                  <AlertTriangle size={15} />
                  <span>Đăng nhập tự do (dự phòng)</span>
                </button>
              </div>
            )}
          </div>
          <Button
            variant="outline"
            disabled={busy || !classes.length}
            onClick={() => {
              setError('');
              setTargetSchoolId(effectiveSchoolFilter || '__all__');
              setTargetMode('attendance');
              setSchoolModalOpen(true);
            }}
          >
            <Building2 size={15} />
            Áp dụng cả trường
          </Button>
        </div>
      </div>

      <div className="student-login-summary" aria-label="Tổng hợp chế độ đăng nhập">
        <span className="student-login-pill is-attendance">
          {counts.attendance} lớp Điểm danh
        </span>
        <span className="student-login-pill is-pin">{counts.pin} lớp Mã PIN</span>
        <span className="student-login-pill is-free">{counts.free} lớp Tự do</span>
      </div>

      {error && (
        <p role="alert" className="form-error">
          {error}
        </p>
      )}
      {notice && (
        <p role="status" className="roster-success">
          {notice}
        </p>
      )}

      <div className="teacher-table-wrap">
        <table className="teacher-table users-table">
          <thead>
            <tr>
              <th>
                <input
                  type="checkbox"
                  aria-label="Chọn tất cả lớp"
                  disabled={!visibleClasses.length}
                  checked={
                    !!visibleClasses.length &&
                    selectedVisible.length === visibleClasses.length
                  }
                  onChange={e =>
                    setSelectedIds(e.target.checked ? visibleClasses.map(c => c.id) : [])
                  }
                />
              </th>
              <th>Lớp học</th>
              <th>Khối</th>
              {showSchoolColumn && <th>Trường / Cơ sở</th>}
              {(user.role === 'admin' || user.role === 'manager') && <th>Giáo viên</th>}
              <th>Học sinh</th>
              <th>Chế độ đăng nhập</th>
            </tr>
          </thead>
          <tbody>
            {visibleClasses.map(cls => {
              const mode = resolveLoginMode(cls);
              return (
                <tr key={cls.id}>
                  <td>
                    <input
                      type="checkbox"
                      aria-label={`Chọn lớp ${cls.name}`}
                      checked={selectedIds.includes(cls.id)}
                      onChange={e =>
                        setSelectedIds(cur =>
                          e.target.checked ? [...cur, cls.id] : cur.filter(id => id !== cls.id),
                        )
                      }
                    />
                  </td>
                  <td>
                    <b>{cls.name}</b>
                  </td>
                  <td>{cls.grade}</td>
                  {showSchoolColumn && <td>{cls.schoolLabel || cls.schoolName || '—'}</td>}
                  {(user.role === 'admin' || user.role === 'manager') && (
                    <td>{cls.teacherName || '—'}</td>
                  )}
                  <td>{cls.students}</td>
                  <td>
                    <div
                      className="student-login-segment"
                      role="group"
                      aria-label={`Chế độ đăng nhập lớp ${cls.name}`}
                    >
                      <button
                        type="button"
                        disabled={busy}
                        aria-pressed={mode === 'attendance'}
                        className={mode === 'attendance' ? 'is-selected is-attendance' : ''}
                        onClick={() =>
                          mode !== 'attendance' &&
                          requestModeChange([cls.id], 'attendance', `lớp ${cls.name}`)
                        }
                      >
                        Điểm danh
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        aria-pressed={mode === 'pin'}
                        className={mode === 'pin' ? 'is-selected is-pin' : ''}
                        onClick={() =>
                          mode !== 'pin' &&
                          requestModeChange([cls.id], 'pin', `lớp ${cls.name}`)
                        }
                      >
                        Mã PIN
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        aria-pressed={mode === 'free'}
                        className={mode === 'free' ? 'is-selected is-free' : ''}
                        onClick={() =>
                          mode !== 'free' &&
                          requestModeChange([cls.id], 'free', `lớp ${cls.name}`)
                        }
                      >
                        Tự do
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
            {!visibleClasses.length && (
              <tr>
                <td colSpan={7} className="users-empty">
                  Chưa có lớp học phù hợp.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {confirmFree && (
        <EditorDialog
          title="Xác nhận bật Đăng nhập tự do"
          alert
          busy={busy}
          onClose={() => !busy && setConfirmFree(null)}
        >
          <div className="roster-form">
            <div className="student-login-warning">
              <b>Lưu ý bảo mật:</b> Khi bật <b>Đăng nhập tự do</b> cho{' '}
              <b>{confirmFree.label}</b>, học sinh sẽ vào học trực tiếp{' '}
              <b>không cần chờ điểm danh và không cần nhập mã PIN</b>. Chế độ này chỉ nên dùng dự
              phòng tạm thời khi gặp sự cố.
            </div>
            <div className="users-dialog-actions">
              <Button
                type="button"
                variant="outline"
                disabled={busy}
                onClick={() => setConfirmFree(null)}
              >
                Hủy
              </Button>
              <Button
                type="button"
                disabled={busy}
                onClick={() =>
                  void applyMode(confirmFree.classIds, 'free', confirmFree.label)
                }
              >
                {busy ? 'Đang áp dụng…' : 'Xác nhận bật tự do'}
              </Button>
            </div>
          </div>
        </EditorDialog>
      )}

      {pinResetTarget && (
        <RosterBulkDialog
          action={{
            kind: 'classes.reset-pin',
            classes: pinResetTarget.classes,
            students: pinResetTarget.students,
          }}
          classes={classes}
          onClose={() => setPinResetTarget(null)}
          onSaved={() => {
            setSelectedIds([]);
            onChanged?.();
          }}
        />
      )}

      {schoolModalOpen && (
        <EditorDialog
          title="Áp dụng chế độ đăng nhập cho cả trường"
          busy={busy}
          onClose={() => !busy && setSchoolModalOpen(false)}
        >
          <form className="roster-form" onSubmit={submitSchoolApply}>
            <label>
              Phạm vi áp dụng
              <select
                aria-label="Phạm vi trường áp dụng"
                value={targetSchoolId}
                disabled={busy}
                onChange={e => setTargetSchoolId(e.target.value)}
              >
                <option value="__all__">Tất cả ({classes.length} lớp)</option>
                {schoolTree.map(s => (
                  <option key={s.id} value={s.id}>
                    {s.isBranch ? `└ ${s.name}` : s.name}
                  </option>
                ))}
              </select>
            </label>
            <fieldset className="student-login-modes-radio">
              <legend>Chọn chế độ đăng nhập</legend>
              <label className="student-login-radio-option">
                <input
                  type="radio"
                  name="school-login-mode"
                  checked={targetMode === 'attendance'}
                  onChange={() => setTargetMode('attendance')}
                />
                <span>
                  <b>Đăng nhập theo Điểm danh</b>
                  <small>Lớp phải được điểm danh trước khi học sinh vào học (không cần PIN).</small>
                </span>
              </label>
              <label className="student-login-radio-option">
                <input
                  type="radio"
                  name="school-login-mode"
                  checked={targetMode === 'pin'}
                  onChange={() => setTargetMode('pin')}
                />
                <span>
                  <b>Đăng nhập theo mã PIN</b>
                  <small>Học sinh nhập mã PIN 4 số để vào học, không chờ điểm danh.</small>
                </span>
              </label>
              <label className="student-login-radio-option">
                <input
                  type="radio"
                  name="school-login-mode"
                  checked={targetMode === 'free'}
                  onChange={() => setTargetMode('free')}
                />
                <span>
                  <b>Đăng nhập tự do (dự phòng)</b>
                  <small>Vào học trực tiếp không cần điểm danh và không cần PIN.</small>
                </span>
              </label>
            </fieldset>
            <div className="users-dialog-actions">
              <Button
                type="button"
                variant="outline"
                disabled={busy}
                onClick={() => setSchoolModalOpen(false)}
              >
                Hủy
              </Button>
              <Button type="submit" disabled={busy}>
                {busy ? 'Đang áp dụng…' : 'Áp dụng'}
              </Button>
            </div>
          </form>
        </EditorDialog>
      )}
    </section>
  );
}
