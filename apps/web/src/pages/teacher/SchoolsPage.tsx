import { useCallback, useEffect, useMemo, useState } from 'react';
import { Check, Link2, Pencil, Plus, RefreshCw, Search, Trash2, UserPlus } from 'lucide-react';
import {
  buildSchoolTree,
  type SchoolRecord,
  type SchoolsResponse,
} from '../../../../../packages/shared/src/teacherCatalog';
import { apiFetch } from '../../lib/api';
import { Button } from '../../components/ui/button';
import EditorDialog from './components/EditorDialog';
import QuickTeacherDialog from './components/QuickTeacherDialog';
import './schools.css';

type DialogState =
  | { mode: 'create'; parentId: string }
  | { mode: 'edit'; school: SchoolRecord }
  | { mode: 'delete'; school: SchoolRecord }
  | null;

export default function SchoolsPage({ onChanged }: { onChanged?: () => void } = {}) {
  const [data, setData] = useState<SchoolsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [dialog, setDialog] = useState<DialogState>(null);
  const [quickTeacherSchoolId, setQuickTeacherSchoolId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState('');
  const [copiedId, setCopiedId] = useState('');

  const [name, setName] = useState('');
  const [parentId, setParentId] = useState('');
  const [code, setCode] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [note, setNote] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const result = await apiFetch<SchoolsResponse>('/api/teacher/schools');
      setData(result);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Chưa tải được danh sách trường/trung tâm.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  function openCreate(initialParentId = '') {
    setName('');
    setParentId(initialParentId);
    setCode('');
    setPhone('');
    setAddress('');
    setNote('');
    setFormError('');
    setDialog({ mode: 'create', parentId: initialParentId });
  }

  function openEdit(school: SchoolRecord) {
    setName(school.name);
    setParentId(school.parentId || '');
    setCode(school.code || '');
    setPhone(school.phone || '');
    setAddress(school.address || '');
    setNote(school.note || '');
    setFormError('');
    setDialog({ mode: 'edit', school });
  }

  function openDelete(school: SchoolRecord) {
    setFormError('');
    setDialog({ mode: 'delete', school });
  }

  async function copyStudentLink(school: SchoolRecord) {
    const param = school.code || school.id;
    const url = `${window.location.origin}/?school=${encodeURIComponent(param)}`;
    try {
      await navigator.clipboard?.writeText(url);
      setCopiedId(school.id);
      window.setTimeout(() => setCopiedId(current => (current === school.id ? '' : current)), 2000);
    } catch {
      window.prompt('Sao chép link đăng nhập học sinh:', url);
    }
  }

  async function saveSchool(e: React.FormEvent) {
    e.preventDefault();
    if (!dialog || dialog.mode === 'delete' || busy) return;
    const cleanName = name.trim();
    if (!cleanName) {
      setFormError('Hãy nhập tên trường/trung tâm.');
      return;
    }
    setBusy(true);
    setFormError('');
    const payload = {
      parentId: parentId || null,
      name: cleanName,
      code: code.trim() || null,
      phone: phone.trim(),
      address: address.trim(),
      note: note.trim(),
    };
    try {
      if (dialog.mode === 'create') {
        await apiFetch('/api/teacher/schools', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
      } else {
        await apiFetch(`/api/teacher/schools/${encodeURIComponent(dialog.school.id)}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
      }
      setDialog(null);
      await load();
      onChanged?.();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Chưa lưu được thông tin trường/trung tâm.');
    } finally {
      setBusy(false);
    }
  }

  async function confirmDelete() {
    if (!dialog || dialog.mode !== 'delete' || busy) return;
    setBusy(true);
    setFormError('');
    try {
      await apiFetch(`/api/teacher/schools/${encodeURIComponent(dialog.school.id)}`, {
        method: 'DELETE',
      });
      setDialog(null);
      await load();
      onChanged?.();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Chưa xóa được trường/trung tâm.');
    } finally {
      setBusy(false);
    }
  }

  const rootSchools = useMemo(
    () => (data?.schools || []).filter(s => !s.parentId),
    [data],
  );

  const treeRows = useMemo(() => {
    const all = buildSchoolTree(data?.schools || []);
    const needle = query.trim().toLocaleLowerCase('vi');
    if (!needle) return all;
    const match = (s: SchoolRecord) =>
      [s.name, s.parentName || '', s.code || '', s.address, s.phone, s.note]
        .join(' ')
        .toLocaleLowerCase('vi')
        .includes(needle);
    const matchedParents = new Set(
      all.filter(s => s.isBranch && match(s) && s.parentId).map(s => s.parentId!),
    );
    return all.filter(s => match(s) || matchedParents.has(s.id));
  }, [data, query]);

  const canManage = !!data?.canManage;
  const editingHasBranches =
    dialog?.mode === 'edit' &&
    ((dialog.school.branchCount ?? 0) > 0 ||
      (data?.schools || []).some(s => s.parentId === dialog.school.id));

  return (
    <section className="schools-page">
      <div className="schools-toolbar">
        <label className="schools-search-field">
          <span>Tìm kiếm</span>
          <span className="schools-search-box">
            <Search size={15} />
            <input
              aria-label="Tìm trường/trung tâm"
              placeholder="Tìm tên, mã, địa chỉ hoặc SĐT…"
              value={query}
              onChange={e => setQuery(e.target.value)}
            />
          </span>
        </label>
        <div className="schools-toolbar-actions">
          <Button variant="outline" disabled={loading} onClick={() => void load()}>
            <RefreshCw size={15} />
            Tải lại
          </Button>
          {canManage && (
            <>
              <Button
                variant="outline"
                disabled={loading || !data?.schools.length}
                onClick={() =>
                  setQuickTeacherSchoolId(data?.currentSchoolId || data?.schools[0]?.id || '')
                }
              >
                <UserPlus size={15} />
                Thêm giáo viên
              </Button>
              <Button disabled={loading} onClick={() => openCreate('')}>
                <Plus size={15} />
                Thêm trường/trung tâm
              </Button>
            </>
          )}
        </div>
      </div>

      {error && (
        <p role="alert" className="form-error">
          {error}
        </p>
      )}

      {loading && !data ? (
        <p role="status">Đang tải danh sách trường/trung tâm…</p>
      ) : (
        <div className="teacher-table-wrap">
          <table className="teacher-table schools-table">
            <thead>
              <tr>
                <th>Tên trường/trung tâm</th>
                <th>Địa chỉ / Liên hệ</th>
                <th>Quy mô</th>
                <th>Ghi chú</th>
                <th>Thao tác</th>
              </tr>
            </thead>
            <tbody>
              {treeRows.map(school => {
                const isCurrent = school.id === data?.currentSchoolId;
                const inUse =
                  isCurrent ||
                  school.teachers > 0 ||
                  school.classes > 0 ||
                  school.branchCount > 0;
                const hasBranches = !school.isBranch && school.branchCount > 0;
                return (
                  <tr
                    key={school.id}
                    className={school.isBranch ? 'schools-branch-row' : undefined}
                  >
                    <td>
                      <div
                        className={
                          school.isBranch
                            ? 'schools-name-cell is-branch'
                            : 'schools-name-cell'
                        }
                      >
                        {school.isBranch && (
                          <span className="schools-branch-mark" aria-hidden="true">
                            └
                          </span>
                        )}
                        <b>{school.name}</b>
                        {school.isBranch && (
                          <span className="schools-branch-badge">Phân hiệu</span>
                        )}
                        {isCurrent && (
                          <span className="schools-current-badge">Trường hiện tại</span>
                        )}
                      </div>
                      {school.code && (
                        <small className={school.isBranch ? 'schools-branch-meta' : undefined}>
                          Mã: {school.code}
                        </small>
                      )}
                    </td>
                    <td>
                      <span>{school.address || '—'}</span>
                      {school.phone && <small>SĐT: {school.phone}</small>}
                    </td>
                    <td className="schools-scale-cell">
                      {hasBranches ? (
                        <>
                          <span>
                            {school.totalClasses} lớp · {school.totalStudents} học sinh
                          </span>
                          <small className="schools-scale-sub">
                            Tổng {school.branchCount} phân hiệu · {school.totalTeachers} GV
                          </small>
                        </>
                      ) : (
                        <>
                          <span>{school.teachers} giáo viên</span>
                          <small className="schools-scale-sub">
                            {school.classes} lớp · {school.students} học sinh
                          </small>
                        </>
                      )}
                    </td>
                    <td>{school.note || '—'}</td>
                    <td>
                      <div className="schools-row-actions">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => void copyStudentLink(school)}
                          title="Sao chép link đăng nhập học sinh cho cơ sở này"
                        >
                          {copiedId === school.id ? (
                            <>
                              <Check size={14} />
                              Đã chép
                            </>
                          ) : (
                            <>
                              <Link2 size={14} />
                              Link HS
                            </>
                          )}
                        </Button>
                        {canManage && (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => setQuickTeacherSchoolId(school.id)}
                          >
                            <UserPlus size={14} />
                            Giáo viên
                          </Button>
                        )}
                        {canManage && !school.isBranch && (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => openCreate(school.id)}
                          >
                            <Plus size={14} />
                            Chi nhánh
                          </Button>
                        )}
                        {canManage && (
                          <>
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => openEdit(school)}
                            >
                              <Pencil size={14} />
                              Sửa
                            </Button>
                            <Button
                              size="sm"
                              variant="ghost"
                              className="schools-delete-btn"
                              disabled={inUse}
                              title={
                                isCurrent
                                  ? 'Không thể xóa trường hiện tại của bạn'
                                  : school.branchCount > 0
                                    ? 'Trường đang có chi nhánh/phân hiệu'
                                    : inUse
                                      ? 'Trường đang có giáo viên hoặc lớp học'
                                      : 'Xóa trường/trung tâm'
                              }
                              onClick={() => openDelete(school)}
                            >
                              <Trash2 size={14} />
                              Xóa
                            </Button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
              {!treeRows.length && (
                <tr>
                  <td colSpan={5} className="schools-empty">
                    Chưa có trường/trung tâm nào phù hợp.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {dialog && (dialog.mode === 'create' || dialog.mode === 'edit') && (
        <EditorDialog
          title={
            dialog.mode === 'create'
              ? parentId
                ? 'Thêm chi nhánh/phân hiệu'
                : 'Thêm trường/trung tâm'
              : 'Sửa trường/trung tâm'
          }
          onClose={() => !busy && setDialog(null)}
        >
          <form className="roster-form" onSubmit={e => void saveSchool(e)}>
            <label>
              Trường cha
              <select
                aria-label="Trường cha"
                value={parentId}
                disabled={busy || editingHasBranches}
                onChange={e => setParentId(e.target.value)}
              >
                <option value="">Không (Trường chính / Trung tâm)</option>
                {rootSchools
                  .filter(r => dialog.mode !== 'edit' || r.id !== dialog.school.id)
                  .map(r => (
                    <option key={r.id} value={r.id}>
                      {r.name}
                    </option>
                  ))}
              </select>
            </label>
            {editingHasBranches && (
              <p className="schools-form-note">
                Trường đang có chi nhánh con nên không thể chuyển thành chi nhánh của trường khác.
              </p>
            )}
            <label>
              Tên trường/trung tâm
              <input
                aria-label="Tên trường/trung tâm"
                required
                maxLength={160}
                value={name}
                disabled={busy}
                placeholder={
                  parentId
                    ? 'Ví dụ: Cơ sở 2 / Phân hiệu Bình Phú'
                    : 'Ví dụ: Trường Tiểu học Nguyễn Trãi'
                }
                onChange={e => setName(e.target.value)}
              />
            </label>
            <div className="schools-form-row">
              <label>
                Mã trường/trung tâm
                <input
                  aria-label="Mã trường/trung tâm"
                  maxLength={40}
                  value={code}
                  disabled={busy}
                  placeholder="Ví dụ: TH-NT-CS2"
                  onChange={e => setCode(e.target.value)}
                />
              </label>
              <label>
                Số điện thoại
                <input
                  aria-label="Số điện thoại"
                  maxLength={30}
                  value={phone}
                  disabled={busy}
                  placeholder="Ví dụ: 0901234567"
                  onChange={e => setPhone(e.target.value)}
                />
              </label>
            </div>
            <label>
              Địa chỉ
              <input
                aria-label="Địa chỉ"
                maxLength={300}
                value={address}
                disabled={busy}
                placeholder="Số nhà, đường, phường/xã, quận/huyện…"
                onChange={e => setAddress(e.target.value)}
              />
            </label>
            <label>
              Ghi chú
              <textarea
                aria-label="Ghi chú"
                maxLength={1000}
                rows={3}
                value={note}
                disabled={busy}
                onChange={e => setNote(e.target.value)}
              />
            </label>
            {formError && (
              <p role="alert" className="form-error">
                {formError}
              </p>
            )}
            <div className="schools-dialog-actions">
              <Button
                type="button"
                variant="outline"
                disabled={busy}
                onClick={() => setDialog(null)}
              >
                Hủy
              </Button>
              <Button type="submit" disabled={busy}>
                {busy ? 'Đang lưu…' : dialog.mode === 'create' ? 'Thêm mới' : 'Lưu thay đổi'}
              </Button>
            </div>
          </form>
        </EditorDialog>
      )}

      {dialog?.mode === 'delete' && (
        <EditorDialog title="Xóa trường/trung tâm" alert onClose={() => !busy && setDialog(null)}>
          <p className="roster-confirm-text">
            Bạn có chắc muốn xóa <b>{dialog.school.name}</b>? Thao tác này không thể hoàn tác.
          </p>
          {formError && (
            <p role="alert" className="form-error">
              {formError}
            </p>
          )}
          <div className="schools-dialog-actions">
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={() => setDialog(null)}
            >
              Hủy
            </Button>
            <Button
              type="button"
              disabled={busy}
              onClick={() => void confirmDelete()}
            >
              {busy ? 'Đang xóa…' : 'Xác nhận xóa'}
            </Button>
          </div>
        </EditorDialog>
      )}
      {quickTeacherSchoolId !== null && data && (
        <QuickTeacherDialog
          schools={data.schools}
          initialSchoolId={quickTeacherSchoolId || undefined}
          onClose={() => setQuickTeacherSchoolId(null)}
          onCreated={() => {
            void load();
            onChanged?.();
          }}
        />
      )}
    </section>
  );
}
