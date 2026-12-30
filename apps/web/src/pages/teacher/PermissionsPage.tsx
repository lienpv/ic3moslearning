import { useCallback, useEffect, useMemo, useState } from 'react';
import { NavLink } from 'react-router-dom';
import { Lock, RefreshCw, Search, ShieldCheck, Unlock } from 'lucide-react';
import {
  buildSchoolTree,
  defaultPermissionsForRole,
  effectivePermissions,
  formatSchoolLabel,
  PERMISSION_DEFINITIONS,
  roleLabel,
  type PermissionKey,
  type SchoolRecord,
  type SchoolsResponse,
  type TeacherUserRecord,
  type TeacherUsersResponse,
  type UserRole,
} from '../../../../../packages/shared/src/teacherCatalog';
import { apiFetch } from '../../lib/api';
import type { UserSession } from '../../components/LoginPanel';
import { Button } from '../../components/ui/button';
import EditorDialog from './components/EditorDialog';
import './users.css';

export default function PermissionsPage({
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

  const [editing, setEditing] = useState<TeacherUserRecord | null>(null);
  const [role, setRole] = useState<UserRole>('teacher');
  const [permissions, setPermissions] = useState<Record<PermissionKey, boolean>>(
    defaultPermissionsForRole('teacher'),
  );
  const [schoolIds, setSchoolIds] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState('');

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
      setError(err instanceof Error ? err.message : 'Chưa tải được danh sách phân quyền.');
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
          Chức năng phân quyền tài khoản chỉ dành cho Quản trị (Admin).
        </div>
      </section>
    );
  }

  function openEdit(account: TeacherUserRecord) {
    setEditing(account);
    setRole(account.role);
    setPermissions(effectivePermissions(account.role, account.permissions));
    setSchoolIds([...account.schoolIds]);
    setFormError('');
  }

  function handleRoleChange(nextRole: UserRole) {
    setRole(nextRole);
    setPermissions(defaultPermissionsForRole(nextRole));
  }

  function togglePerm(key: PermissionKey) {
    setPermissions(current => ({ ...current, [key]: !current[key] }));
  }

  function toggleSchool(id: string) {
    setSchoolIds(current =>
      current.includes(id) ? current.filter(x => x !== id) : [...current, id],
    );
  }

  async function savePermissions(e: React.FormEvent) {
    e.preventDefault();
    if (!editing || busy) return;
    if (!schoolIds.length) {
      setFormError('Hãy chọn ít nhất 1 trường/cơ sở thuộc phạm vi.');
      return;
    }
    setBusy(true);
    setFormError('');
    try {
      const primary = schoolIds.includes(editing.schoolId) ? editing.schoolId : schoolIds[0];
      await apiFetch(`/api/teacher/users/${encodeURIComponent(editing.id)}`, {
        method: 'PUT',
        body: JSON.stringify({
          role,
          permissions: role === 'admin' ? {} : permissions,
          schoolIds,
          schoolId: primary,
        }),
      });
      setEditing(null);
      await load();
      onChanged?.();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Chưa lưu được phân quyền.');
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
              <option value="manager">Manager</option>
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
                aria-label="Tìm tài khoản"
                placeholder="Tên, tài khoản hoặc trường…"
                value={query}
                onChange={e => setQuery(e.target.value)}
              />
            </span>
          </label>
        </div>
        <div className="users-toolbar-actions">
          <NavLink className="users-link-btn" to="/giao-vien/giao-vien">
            Danh sách giáo viên →
          </NavLink>
          <Button variant="outline" disabled={loading} onClick={() => void load()}>
            <RefreshCw size={15} />
            Tải lại
          </Button>
        </div>
      </div>

      {error && (
        <p role="alert" className="form-error">
          {error}
        </p>
      )}

      {loading && !data ? (
        <p role="status">Đang tải danh sách phân quyền…</p>
      ) : (
        <div className="teacher-table-wrap">
          <table className="teacher-table users-table">
            <thead>
              <tr>
                <th>Tài khoản</th>
                <th>Vai trò</th>
                <th>Quyền chi tiết</th>
                <th>Phạm vi trường / cơ sở</th>
                <th>Trạng thái</th>
                <th>Thao tác</th>
              </tr>
            </thead>
            <tbody>
              {filteredUsers.map(account => {
                const isSelf = account.id === data?.currentUserId;
                const eff = effectivePermissions(account.role, account.permissions);
                const enabledDefs = PERMISSION_DEFINITIONS.filter(d => eff[d.key]);
                return (
                  <tr key={account.id}>
                    <td>
                      <div className="users-name-cell">
                        <b>{account.displayName}</b>
                        {isSelf && <span className="users-badge is-self">Bạn</span>}
                      </div>
                      <small>@{account.username}</small>
                    </td>
                    <td>
                      <span
                        className={`users-badge ${
                          account.role === 'admin'
                            ? 'is-role-admin'
                            : account.role === 'manager'
                              ? 'is-role-manager'
                              : 'is-role-teacher'
                        }`}
                      >
                        {roleLabel(account.role)}
                      </span>
                    </td>
                    <td>
                      {account.role === 'admin' ? (
                        <span className="users-perm-all">Toàn quyền hệ thống</span>
                      ) : enabledDefs.length ? (
                        <div className="users-school-chips">
                          {enabledDefs.map(def => (
                            <span key={def.key} className="users-perm-chip">
                              {def.label}
                            </span>
                          ))}
                        </div>
                      ) : (
                        <span className="users-perm-none">Chưa cấp quyền bổ sung</span>
                      )}
                    </td>
                    <td>
                      {account.role === 'admin' ? (
                        <span className="users-perm-all">Toàn hệ thống</span>
                      ) : (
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
                      )}
                    </td>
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
                          <ShieldCheck size={14} />
                          Phân quyền
                        </Button>
                        {!isSelf && (
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={busy}
                            onClick={() => void toggleActive(account)}
                          >
                            {account.active ? <Lock size={14} /> : <Unlock size={14} />}
                            {account.active ? 'Khóa' : 'Mở khóa'}
                          </Button>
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

      {editing && (
        <EditorDialog
          title={`Phân quyền: ${editing.displayName}`}
          busy={busy}
          onClose={() => !busy && setEditing(null)}
        >
          <form className="roster-form" onSubmit={e => void savePermissions(e)}>
            <label>
              Vai trò
              <select
                aria-label="Vai trò tài khoản"
                value={role}
                disabled={busy || editing.id === data?.currentUserId}
                onChange={e => handleRoleChange(e.target.value as UserRole)}
              >
                <option value="teacher">Giáo viên</option>
                <option value="manager">Manager (Quản lý trường/trung tâm)</option>
                <option value="admin">Admin (Quản trị hệ thống)</option>
              </select>
            </label>
            <fieldset className="users-school-fieldset">
              <legend>Quyền chức năng chi tiết</legend>
              {role === 'admin' && (
                <p className="roster-hint">Admin luôn có toàn bộ quyền hệ thống.</p>
              )}
              {PERMISSION_DEFINITIONS.map(def => (
                <label key={def.key} className="users-perm-option">
                  <input
                    type="checkbox"
                    checked={role === 'admin' ? true : permissions[def.key]}
                    disabled={busy || role === 'admin'}
                    onChange={() => togglePerm(def.key)}
                  />
                  <span>
                    <b>{def.label}</b>
                    <small>{def.description}</small>
                  </span>
                </label>
              ))}
            </fieldset>
            <fieldset className="users-school-fieldset">
              <legend>Phạm vi trường / cơ sở</legend>
              {role === 'admin' ? (
                <p className="roster-hint">
                  Tài khoản Admin quản trị toàn hệ thống, không giới hạn theo trường/cơ sở.
                </p>
              ) : (
                schoolTree.map(s => (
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
                ))
              )}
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
                onClick={() => setEditing(null)}
              >
                Hủy
              </Button>
              <Button type="submit" disabled={busy}>
                {busy ? 'Đang lưu…' : 'Lưu phân quyền'}
              </Button>
            </div>
          </form>
        </EditorDialog>
      )}
    </section>
  );
}
