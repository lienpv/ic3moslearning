import { useCallback, useEffect, useMemo, useState } from 'react';
import { Pencil, Plus, RefreshCw, Search, Trash2 } from 'lucide-react';
import type { SchoolRecord, SchoolsResponse } from '../../../../../packages/shared/src/teacherCatalog';
import { apiFetch } from '../../lib/api';
import { Button } from '../../components/ui/button';
import EditorDialog from './components/EditorDialog';
import './schools.css';

type DialogState =
  | { mode: 'create' }
  | { mode: 'edit'; school: SchoolRecord }
  | { mode: 'delete'; school: SchoolRecord }
  | null;

export default function SchoolsPage() {
  const [data, setData] = useState<SchoolsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [dialog, setDialog] = useState<DialogState>(null);
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState('');

  const [name, setName] = useState('');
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

  function openCreate() {
    setName('');
    setCode('');
    setPhone('');
    setAddress('');
    setNote('');
    setFormError('');
    setDialog({ mode: 'create' });
  }

  function openEdit(school: SchoolRecord) {
    setName(school.name);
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
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Chưa xóa được trường/trung tâm.');
    } finally {
      setBusy(false);
    }
  }

  const schools = useMemo(() => {
    const list = data?.schools || [];
    const needle = query.trim().toLocaleLowerCase('vi');
    if (!needle) return list;
    return list.filter(s =>
      [s.name, s.code || '', s.address, s.phone, s.note]
        .join(' ')
        .toLocaleLowerCase('vi')
        .includes(needle),
    );
  }, [data, query]);

  const canManage = !!data?.canManage;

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
            <Button disabled={loading} onClick={openCreate}>
              <Plus size={15} />
              Thêm trường/trung tâm
            </Button>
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
                {canManage && <th>Thao tác</th>}
              </tr>
            </thead>
            <tbody>
              {schools.map(school => {
                const isCurrent = school.id === data?.currentSchoolId;
                const inUse = isCurrent || school.teachers > 0 || school.classes > 0;
                return (
                  <tr key={school.id}>
                    <td>
                      <div className="schools-name-cell">
                        <b>{school.name}</b>
                        {isCurrent && <span className="schools-current-badge">Trường hiện tại</span>}
                      </div>
                      {school.code && <small>Mã: {school.code}</small>}
                    </td>
                    <td>
                      <span>{school.address || '—'}</span>
                      {school.phone && <small>SĐT: {school.phone}</small>}
                    </td>
                    <td className="schools-scale-cell">
                      <span>{school.teachers} giáo viên</span>
                      <small>
                        {school.classes} lớp · {school.students} học sinh
                      </small>
                    </td>
                    <td>{school.note || '—'}</td>
                    {canManage && (
                      <td>
                        <div className="roster-row-actions">
                          <Button size="sm" variant="outline" onClick={() => openEdit(school)}>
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
                                : inUse
                                  ? 'Trường đang có giáo viên hoặc lớp học'
                                  : 'Xóa trường/trung tâm'
                            }
                            onClick={() => openDelete(school)}
                          >
                            <Trash2 size={14} />
                            Xóa
                          </Button>
                        </div>
                      </td>
                    )}
                  </tr>
                );
              })}
              {!schools.length && (
                <tr>
                  <td colSpan={canManage ? 5 : 4} className="schools-empty">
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
          title={dialog.mode === 'create' ? 'Thêm trường/trung tâm' : 'Sửa trường/trung tâm'}
          busy={busy}
          onClose={() => setDialog(null)}
        >
          <form className="topic-editor-form" onSubmit={e => void saveSchool(e)}>
            <fieldset disabled={busy}>
              <label>
                Tên trường/trung tâm
                <input
                  aria-label="Tên trường/trung tâm"
                  required
                  maxLength={160}
                  value={name}
                  onChange={e => setName(e.target.value)}
                />
              </label>
              <div className="schools-form-row">
                <label>
                  Mã trường/trung tâm
                  <input
                    aria-label="Mã trường/trung tâm"
                    maxLength={40}
                    placeholder="VD: TH-NGUYENTRAI"
                    value={code}
                    onChange={e => setCode(e.target.value)}
                  />
                </label>
                <label>
                  Số điện thoại
                  <input
                    aria-label="Số điện thoại"
                    maxLength={30}
                    placeholder="VD: 0901234567"
                    value={phone}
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
                  onChange={e => setAddress(e.target.value)}
                />
              </label>
              <label>
                Ghi chú
                <textarea
                  aria-label="Ghi chú"
                  rows={3}
                  maxLength={1000}
                  value={note}
                  onChange={e => setNote(e.target.value)}
                />
              </label>
            </fieldset>
            {formError && (
              <p role="alert" className="form-error">
                {formError}
              </p>
            )}
            <footer className="question-form-actions">
              <Button type="button" variant="outline" disabled={busy} onClick={() => setDialog(null)}>
                Hủy
              </Button>
              <Button type="submit" disabled={busy}>
                {busy ? 'Đang lưu…' : dialog.mode === 'create' ? 'Thêm mới' : 'Lưu thay đổi'}
              </Button>
            </footer>
          </form>
        </EditorDialog>
      )}

      {dialog && dialog.mode === 'delete' && (
        <EditorDialog
          title="Xóa trường/trung tâm"
          busy={busy}
          alert
          onClose={() => setDialog(null)}
        >
          <div className="topic-editor-form">
            <p>
              Bạn có chắc chắn muốn xóa <b>{dialog.school.name}</b>?
            </p>
            {formError && (
              <p role="alert" className="form-error">
                {formError}
              </p>
            )}
            <footer className="question-form-actions">
              <Button type="button" variant="outline" disabled={busy} onClick={() => setDialog(null)}>
                Hủy
              </Button>
              <Button type="button" disabled={busy} onClick={() => void confirmDelete()}>
                {busy ? 'Đang xóa…' : 'Xác nhận xóa'}
              </Button>
            </footer>
          </div>
        </EditorDialog>
      )}
    </section>
  );
}
