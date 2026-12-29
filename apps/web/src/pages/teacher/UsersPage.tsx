import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Check,
  Copy,
  KeyRound,
  Lock,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  Unlock,
} from 'lucide-react';
import {
  buildSchoolTree,
  formatSchoolLabel,
  type SchoolRecord,
  type SchoolsResponse,
  type TeacherUserRecord,
  type TeacherUsersResponse,
} from '../../../../../packages/shared/src/teacherCatalog';
import { apiFetch } from '../../lib/api';
import type { UserSession } from '../../components/LoginPanel';
import { Button } from '../../components/ui/button';
import EditorDialog from './components/EditorDialog';
import './users.css';

type DialogState =
  | { mode: 'create' }
  | { mode: 'edit'; account: TeacherUserRecord }
  | { mode: 'reset'; account: TeacherUserRecord }
  | { mode: 'delete'; account: TeacherUserRecord }
  | { mode: 'password'; username: string; displayName: string; temporaryPassword: string }
  | null;

export default function UsersPage({
  user,
  onChanged,
}: {
  user: UserSession;
  onChanged?: () => void;
}) {
  const isAdmin = user.role === 'admin';
  const [data, setData] = useState<TeacherUsersResponse | null>(null);
  const [schools, setSchools] = useState<SchoolRecord[]>([]);
  const [loading, setLoading] = useState(isAdmin);
  const [error, setError] = useState('');

  const [schoolFilter, setSchoolFilter] = useState('');
  const [roleFilter, setRoleFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [query, setQuery] = useState('');

  const [dialog, setDialog] = useState<DialogState>(null);
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState('');
  const [copied, setCopied] = useState(false);

  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [role, setRole] = useState<'teacher' | 'admin'>('teacher');
  const [password, setPassword] = useState('');
  const [schoolIds, setSchoolIds] = useState<string[]>([]);

  const load = useCallback(async () => {
    if (!isAdmin) return;
    setLoading(true);
    setError('');
    try {
      const [usersRes, schoolsRes] = await Promise.all([
        apiFetch<TeacherUsersResponse>('/api/teacher/users'),
        apiFetch<SchoolsResponse>('/api/teacher/schools'),
      ]);
      setData(usersRes);
      setSchools(Array.isArray(schoolsRes?.schools) ? schoolsRes.schools : []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Chưa tải được danh sách tài khoản.');
    } finally {
      setLoading(false);
    }
  }, [isAdmin]);

  useEffect(() => {
    void load();
  }, [load]);

  const schoolTree = useMemo(() => buildSchoolTree(schools), [schools]);
  const schoolById = useMemo(
    () => new Map(schoolTree.map(s => [s.id, s])),
    [schoolTree],
  );

  const filteredUsers = useMemo(() => {
    const list = data?.users || [];
    const needle = query.trim().toLocaleLowerCase('vi');
    return list.filter(item => {
      if (schoolFilter && !item.schoolIds.includes(schoolFilter)) return false;
      if (roleFilter && item.role !== roleFilter) return false;
      if (statusFilter === 'active' && !item.active) return false;
      if (statusFilter === 'locked' && item.active) return false;
      if (needle) {
        const schoolText = item.schoolIds
          .map(id => {
            const s = schoolById.get(id);
            return s ? formatSchoolLabel(s) : '';
          })
          .join(' ');
        const hay = `${item.displayName} ${item.username} ${schoolText}`.toLocaleLowerCase('vi');
        if (!hay.includes(needle)) return false;
      }
      return true;
    });
  }, [data, schoolFilter, roleFilter, statusFilter, query, schoolById]);

  if (!isAdmin) {
    return (
      <section className="users-page">
        <div className="users-denied" role="status">
          Chức năng quản lý tài khoản giáo viên và phân quyền chỉ dành cho Quản trị (Admin).
        </div>
      </section>
    );
  }

  function openCreate() {
    setUsername('');
    setDisplayName('');
    setRole('teacher');
    setPassword('');
    const defaultSchool = schoolFilter || schools[0]?.id || user.schoolId;
    setSchoolIds(defaultSchool ? [defaultSchool] : []);
    setFormError('');
    setDialog({ mode: 'create' });
  }

  function openEdit(account: TeacherUserRecord) {
    setUsername(account.username);
    setDisplayName(account.displayName);
    setRole(account.role);
    setPassword('');
    setSchoolIds([...account.schoolIds]);
    setFormError('');
    setDialog({ mode: 'edit', account });
  }

  function toggleSchool(id: string) {
    setSchoolIds(current =>
      current.includes(id) ? current.filter(x => x !== id) : [...current, id],
    );
  }

  async function saveAccount(e: React.FormEvent) {
    e.preventDefault();
    if (!dialog || (dialog.mode !== 'create' && dialog.mode !== 'edit') || busy) return;
    if (!displayName.trim()) {
      setFormError('Hãy nhập họ tên giáo viên.');
      return;
    }
    if (!schoolIds.length) {
      setFormError('Hãy chọn ít nhất 1 trường/cơ sở giảng dạy.');
      return;
    }
    setBusy(true);
    setFormError('');
    try {
      if (dialog.mode === 'create') {
        const res = await apiFetch<{
          id: string;
          username: string;
          displayName: string;
          temporaryPassword: string;
        }>('/api/teacher/users', {
          method: 'POST',
          body: JSON.stringify({
            username: username.trim(),
            displayName: displayName.trim(),
            role,
            schoolIds,
            schoolId: schoolIds[0],
            ...(password.trim() ? { password: password.trim() } : {}),
          }),
        });
        await load();
        onChanged?.();
        setCopied(false);
        setDialog({
          mode: 'password',
          username: res.username,
          displayName: res.displayName,
          temporaryPassword: res.temporaryPassword,
        });
      } else {
        const primary = schoolIds.includes(dialog.account.schoolId)
          ? dialog.account.schoolId
          : schoolIds[0];
        await apiFetch(`/api/teacher/users/${encodeURIComponent(dialog.account.id)}`, {
          method: 'PUT',
          body: JSON.stringify({
            displayName: displayName.trim(),
            role,
            schoolIds,
            schoolId: primary,
          }),
        });
        setDialog(null);
        await load();
        onChanged?.();
      }
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Chưa lưu được tài khoản.');
    } finally {
      setBusy(false);
    }
  }

  async function toggleActive(account: TeacherUserRecord) {
    if (busy || account.id === data?.currentUserId) return;
    setBusy(true);
    setError('');
    try {
      await apiFetch(`/api/teacher/users/${encodeURIComponent(account.id)}`, {
        method: 'PUT',
        body: JSON.stringify({ active: !account.active }),
      });
      await load();
      onChanged?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Chưa cập nhật được trạng thái tài khoản.');
    } finally {
      setBusy(false);
    }
  }

  async function confirmReset(e: React.FormEvent) {
    e.preventDefault();
    if (!dialog || dialog.mode !== 'reset' || busy) return;
    setBusy(true);
    setFormError('');
    try {
      const res = await apiFetch<{ id: string; temporaryPassword: string }>(
        `/api/teacher/users/${encodeURIComponent(dialog.account.id)}/reset-password`,
        {
          method: 'POST',
          body: JSON.stringify(password.trim() ? { password: password.trim() } : {}),
        },
      );
      await load();
      setCopied(false);
      setDialog({
        mode: 'password',
        username: dialog.account.username,
        displayName: dialog.account.displayName,
        temporaryPassword: res.temporaryPassword,
      });
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Chưa cấp lại được mật khẩu.');
    } finally {
      setBusy(false);
    }
  }

  async function confirmDelete() {
    if (!dialog || dialog.mode !== 'delete' || busy) return;
    setBusy(true);
    setFormError('');
    try {
      await apiFetch(`/api/teacher/users/${encodeURIComponent(dialog.account.id)}`, {
        method: 'DELETE',
      });
      setDialog(null);
      await load();
      onChanged?.();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Chưa xóa được tài khoản.');
    } finally {
      setBusy(false);
    }
  }

  async function copyCredentials(info: { username: string; temporaryPassword: string }) {
    const text = `Tên đăng nhập: ${info.username}\nMật khẩu tạm: ${info.temporaryPassword}`;
    try {
      await navigator.clipboard?.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      window.prompt('Sao chép thông tin đăng nhập:', text);
    }
  }

  return (
    <section className="users-page">
      <div className="users-toolbar">
        <div className="users-filters">
          <label className="users-field">
            <span>Trường / Cơ sở</span>
            <select
              aria-label="Lọc theo trường hoặc cơ sở"
              value={schoolFilter}
              onChange={e => setSchoolFilter(e.target.value)}
            >
              <option value="">Tất cả</option>
              {schoolTree.map(s => (
                <option key={s.id} value={s.id}>
                  {s.isBranch ? `└ ${s.name}` : s.name}
                </option>
              ))}
            </select>
          </label>
          <label className="users-field">
            <span>Vai trò</span>
            <select
              aria-label="Lọc theo vai trò"
              value={roleFilter}
              onChange={e => setRoleFilter(e.target.value)}
            >
              <option value="">Tất cả</option>
              <option value="admin">Admin</option>
              <option value="teacher">Giáo viên</option>
            </select>
          </label>
          <label className="users-field">
            <span>Trạng thái</span>
            <select
              aria-label="Lọc theo trạng thái"
              value={statusFilter}
              onChange={e => setStatusFilter(e.target.value)}
            >
              <option value="">Tất cả</option>
              <option value="active">Đang hoạt động</option>
              <option value="locked">Đã khóa</option>
            </select>
          </label>
          <label className="users-field users-search-field">
            <span>Tìm kiếm</span>
            <span className="users-search-box">
              <Search size={15} />
              <input
                aria-label="Tìm giáo viên"
                placeholder="Tên, tài khoản hoặc trường…"
                value={query}
                onChange={e => setQuery(e.target.value)}
              />
            </span>
          </label>
        </div>
        <div className="users-toolbar-actions">
          <Button variant="outline" disabled={loading} onClick={() => void load()}>
            <RefreshCw size={15} />
            Tải lại
          </Button>
          <Button disabled={loading || !schools.length} onClick={openCreate}>
            <Plus size={15} />
            Thêm giáo viên
          </Button>
        </div>
      </div>

      {error && (
        <p role="alert" className="form-error">
          {error}
        </p>
      )}

      {loading && !data ? (
        <p role="status">Đang tải danh sách tài khoản…</p>
      ) : (
        <div className="teacher-table-wrap">
          <table className="teacher-table users-table">
            <thead>
              <tr>
                <th>Giáo viên</th>
                <th>Vai trò</th>
                <th>Trường / Cơ sở giảng dạy</th>
                <th>Lớp</th>
                <th>Trạng thái</th>
                <th>Thao tác</th>
              </tr>
            </thead>
            <tbody>
              {filteredUsers.map(account => {
                const isSelf = account.id === data?.currentUserId;
                return (
                  <tr key={account.id}>
                    <td>
                      <div className="users-name-cell">
                        <b>{account.displayName}</b>
                        {isSelf && <span className="users-badge is-self">Bạn</span>}
                        {account.mustChangePassword && (
                          <span className="users-badge is-warn">Chờ đổi MK</span>
                        )}
                      </div>
                      <small>@{account.username}</small>
                    </td>
                    <td>{account.role === 'admin' ? 'Admin' : 'Giáo viên'}</td>
                    <td>
                      <div className="users-school-chips">
                        {account.schoolIds.map(sid => {
                          const s = schoolById.get(sid);
                          return (
                            <span key={sid} className="users-school-chip">
                              {s ? formatSchoolLabel(s) : sid}
                            </span>
                          );
                        })}
                      </div>
                    </td>
                    <td>{account.classes}</td>
                    <td>
                      <span
                        className={`users-badge ${account.active ? 'is-active' : 'is-locked'}`}
                      >
                        {account.active ? 'Hoạt động' : 'Đã khóa'}
                      </span>
                    </td>
                    <td>
                      <div className="users-row-actions">
                        <Button size="sm" variant="outline" onClick={() => openEdit(account)}>
                          <Pencil size={14} />
                          Sửa
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            setPassword('');
                            setFormError('');
                            setDialog({ mode: 'reset', account });
                          }}
                        >
                          <KeyRound size={14} />
                          Cấp lại MK
                        </Button>
                        {!isSelf && (
                          <>
                            <Button
                              size="sm"
                              variant="outline"
                              disabled={busy}
                              onClick={() => void toggleActive(account)}
                            >
                              {account.active ? <Lock size={14} /> : <Unlock size={14} />}
                              {account.active ? 'Khóa' : 'Mở khóa'}
                            </Button>
                            <Button
                              size="sm"
                              variant="ghost"
                              className="users-delete-btn"
                              disabled={account.hasHistory}
                              title={
                                account.hasHistory
                                  ? 'Tài khoản đang có lớp học hoặc bộ đề nên không thể xóa'
                                  : 'Xóa tài khoản'
                              }
                              onClick={() => {
                                setFormError('');
                                setDialog({ mode: 'delete', account });
                              }}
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
              {!filteredUsers.length && (
                <tr>
                  <td colSpan={6} className="users-empty">
                    Chưa có tài khoản phù hợp.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {dialog && (dialog.mode === 'create' || dialog.mode === 'edit') && (
        <EditorDialog
          title={dialog.mode === 'create' ? 'Thêm giáo viên' : 'Sửa tài khoản giáo viên'}
          onClose={() => !busy && setDialog(null)}
        >
          <form className="roster-form" onSubmit={e => void saveAccount(e)}>
            <div className="users-form-row">
              <label>
                Họ và tên
                <input
                  aria-label="Họ và tên giáo viên"
                  required
                  maxLength={120}
                  value={displayName}
                  disabled={busy}
                  placeholder="Ví dụ: Nguyễn Minh Anh"
                  onChange={e => setDisplayName(e.target.value)}
                />
              </label>
              <label>
                Vai trò
                <select
                  aria-label="Vai trò tài khoản"
                  value={role}
                  disabled={busy || (dialog.mode === 'edit' && dialog.account.id === data?.currentUserId)}
                  onChange={e => setRole(e.target.value as 'teacher' | 'admin')}
                >
                  <option value="teacher">Giáo viên</option>
                  <option value="admin">Admin</option>
                </select>
              </label>
            </div>
            {dialog.mode === 'create' && (
              <div className="users-form-row">
                <label>
                  Tên đăng nhập
                  <input
                    aria-label="Tên đăng nhập"
                    required
                    minLength={3}
                    maxLength={80}
                    value={username}
                    disabled={busy}
                    placeholder="Ví dụ: gv.minhanh"
                    onChange={e => setUsername(e.target.value)}
                  />
                </label>
                <label>
                  Mật khẩu tạm (để trống để tự sinh)
                  <input
                    aria-label="Mật khẩu tạm"
                    minLength={8}
                    maxLength={128}
                    value={password}
                    disabled={busy}
                    placeholder="Tối thiểu 8 ký tự"
                    onChange={e => setPassword(e.target.value)}
                  />
                </label>
              </div>
            )}
            <fieldset className="users-school-fieldset">
              <legend>Trường / Cơ sở giảng dạy</legend>
              {schoolTree.map(s => (
                <label
                  key={s.id}
                  className={s.isBranch ? 'users-school-option is-branch' : 'users-school-option'}
                >
                  <input
                    type="checkbox"
                    checked={schoolIds.includes(s.id)}
                    disabled={busy}
                    onChange={() => toggleSchool(s.id)}
                  />
                  <span>
                    {s.isBranch ? `└ ${s.name}` : s.name}
                    {s.code ? ` (${s.code})` : ''}
                  </span>
                </label>
              ))}
            </fieldset>
            {formError && (
              <p role="alert" className="form-error">
                {formError}
              </p>
            )}
            <div className="users-dialog-actions">
              <Button
                type="button"
                variant="outline"
                disabled={busy}
                onClick={() => setDialog(null)}
              >
                Hủy
              </Button>
              <Button type="submit" disabled={busy}>
                {busy ? 'Đang lưu…' : dialog.mode === 'create' ? 'Tạo tài khoản' : 'Lưu thay đổi'}
              </Button>
            </div>
          </form>
        </EditorDialog>
      )}

      {dialog?.mode === 'reset' && (
        <EditorDialog title="Cấp lại mật khẩu" onClose={() => !busy && setDialog(null)}>
          <form className="roster-form" onSubmit={e => void confirmReset(e)}>
            <p className="roster-confirm-text">
              Cấp lại mật khẩu tạm cho <b>{dialog.account.displayName}</b> (@{dialog.account.username}).
              Các phiên đăng nhập hiện tại của tài khoản sẽ bị đăng xuất và bắt buộc đổi mật khẩu khi vào lại.
            </p>
            <label>
              Mật khẩu tạm mới (để trống để tự sinh)
              <input
                aria-label="Mật khẩu tạm mới"
                minLength={8}
                maxLength={128}
                value={password}
                disabled={busy}
                placeholder="Tối thiểu 8 ký tự"
                onChange={e => setPassword(e.target.value)}
              />
            </label>
            {formError && (
              <p role="alert" className="form-error">
                {formError}
              </p>
            )}
            <div className="users-dialog-actions">
              <Button
                type="button"
                variant="outline"
                disabled={busy}
                onClick={() => setDialog(null)}
              >
                Hủy
              </Button>
              <Button type="submit" disabled={busy}>
                {busy ? 'Đang cấp lại…' : 'Xác nhận cấp lại'}
              </Button>
            </div>
          </form>
        </EditorDialog>
      )}

      {dialog?.mode === 'password' && (
        <EditorDialog title="Thông tin đăng nhập tạm" onClose={() => setDialog(null)}>
          <div className="roster-form">
            <p className="roster-confirm-text">
              Đã cấp mật khẩu tạm cho <b>{dialog.displayName}</b>. Mật khẩu chỉ hiển thị 1 lần tại đây.
            </p>
            <div className="users-temp-box">
              <span>
                Tên đăng nhập: <b>{dialog.username}</b>
              </span>
              <code>{dialog.temporaryPassword}</code>
            </div>
            <div className="users-dialog-actions">
              <Button
                type="button"
                variant="outline"
                onClick={() =>
                  void copyCredentials({
                    username: dialog.username,
                    temporaryPassword: dialog.temporaryPassword,
                  })
                }
              >
                {copied ? <Check size={15} /> : <Copy size={15} />}
                {copied ? 'Đã sao chép' : 'Sao chép'}
              </Button>
              <Button type="button" onClick={() => setDialog(null)}>
                Đóng
              </Button>
            </div>
          </div>
        </EditorDialog>
      )}

      {dialog?.mode === 'delete' && (
        <EditorDialog title="Xóa tài khoản" alert onClose={() => !busy && setDialog(null)}>
          <p className="roster-confirm-text">
            Bạn có chắc muốn xóa tài khoản <b>{dialog.account.displayName}</b> (@{dialog.account.username})?
          </p>
          {formError && (
            <p role="alert" className="form-error">
              {formError}
            </p>
          )}
          <div className="users-dialog-actions">
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={() => setDialog(null)}
            >
              Hủy
            </Button>
            <Button type="button" disabled={busy} onClick={() => void confirmDelete()}>
              {busy ? 'Đang xóa…' : 'Xác nhận xóa'}
            </Button>
          </div>
        </EditorDialog>
      )}
    </section>
  );
}
