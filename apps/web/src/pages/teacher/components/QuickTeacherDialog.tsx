import { useMemo, useState } from 'react';
import { Check, Copy } from 'lucide-react';
import {
  buildSchoolTree,
  type SchoolRecord,
} from '../../../../../../packages/shared/src/teacherCatalog';
import { apiFetch } from '../../../lib/api';
import { Button } from '../../../components/ui/button';
import EditorDialog from './EditorDialog';
import '../users.css';

interface CreatedAccount {
  username: string;
  displayName: string;
  temporaryPassword: string;
}

export default function QuickTeacherDialog({
  schools,
  initialSchoolId,
  onClose,
  onCreated,
}: {
  schools: SchoolRecord[];
  initialSchoolId?: string;
  onClose: () => void;
  onCreated: () => void;
}) {
  const schoolTree = useMemo(() => buildSchoolTree(schools), [schools]);
  const [displayName, setDisplayName] = useState('');
  const [username, setUsername] = useState('');
  const [role, setRole] = useState<'teacher' | 'admin'>('teacher');
  const [password, setPassword] = useState('');
  const [schoolIds, setSchoolIds] = useState<string[]>(() => {
    const fallback = initialSchoolId && schools.some(s => s.id === initialSchoolId)
      ? initialSchoolId
      : schools[0]?.id || '';
    return fallback ? [fallback] : [];
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [created, setCreated] = useState<CreatedAccount | null>(null);
  const [copied, setCopied] = useState(false);

  function toggleSchool(id: string) {
    setSchoolIds(current =>
      current.includes(id) ? current.filter(x => x !== id) : [...current, id],
    );
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    if (!displayName.trim()) {
      setError('Hãy nhập họ tên giáo viên.');
      return;
    }
    if (!schoolIds.length) {
      setError('Hãy chọn ít nhất 1 trường/cơ sở giảng dạy.');
      return;
    }
    setBusy(true);
    setError('');
    try {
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
      onCreated();
      setCreated({
        username: res.username,
        displayName: res.displayName,
        temporaryPassword: res.temporaryPassword,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Chưa tạo được tài khoản giáo viên.');
    } finally {
      setBusy(false);
    }
  }

  async function copyCredentials() {
    if (!created) return;
    const text = `Tên đăng nhập: ${created.username}\nMật khẩu tạm: ${created.temporaryPassword}`;
    try {
      await navigator.clipboard?.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      window.prompt('Sao chép thông tin đăng nhập:', text);
    }
  }

  if (created) {
    return (
      <EditorDialog title="Thông tin đăng nhập tạm" onClose={onClose}>
        <div className="roster-form">
          <p className="roster-confirm-text">
            Đã tạo tài khoản cho <b>{created.displayName}</b>. Mật khẩu tạm chỉ hiển thị 1 lần tại đây.
          </p>
          <div className="users-temp-box">
            <span>
              Tên đăng nhập: <b>{created.username}</b>
            </span>
            <code>{created.temporaryPassword}</code>
          </div>
          <div className="users-dialog-actions">
            <Button type="button" variant="outline" onClick={() => void copyCredentials()}>
              {copied ? <Check size={15} /> : <Copy size={15} />}
              {copied ? 'Đã sao chép' : 'Sao chép'}
            </Button>
            <Button type="button" onClick={onClose}>
              Đóng
            </Button>
          </div>
        </div>
      </EditorDialog>
    );
  }

  return (
    <EditorDialog title="Thêm nhanh giáo viên" busy={busy} onClose={onClose}>
      <form className="roster-form" onSubmit={e => void submit(e)}>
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
              disabled={busy}
              onChange={e => setRole(e.target.value as 'teacher' | 'admin')}
            >
              <option value="teacher">Giáo viên</option>
              <option value="admin">Admin</option>
            </select>
          </label>
        </div>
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
        {error && (
          <p role="alert" className="form-error">
            {error}
          </p>
        )}
        <div className="users-dialog-actions">
          <Button type="button" variant="outline" disabled={busy} onClick={onClose}>
            Hủy
          </Button>
          <Button type="submit" disabled={busy}>
            {busy ? 'Đang tạo…' : 'Tạo tài khoản'}
          </Button>
        </div>
      </form>
    </EditorDialog>
  );
}
