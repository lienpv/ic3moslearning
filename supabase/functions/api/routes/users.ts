import type { Context, Hono } from 'hono';
import type { ApiConfig, ApiDb } from '../../_shared/db.ts';
import { hashSecret } from '../../_shared/password.ts';
import { requestSessionToken, tokenHash } from '../../_shared/session.ts';
import { ApiError } from './auth.ts';
import { readTeacherBody } from './teacherInput.ts';

const uuid = (v: unknown): v is string =>
  typeof v === 'string' && /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(v);

const clean = (v: string) => v.normalize('NFC').trim().replace(/\s+/g, ' ');

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789';

function generateTempPassword(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(8));
  let suffix = '';
  for (let i = 0; i < bytes.length; i++) {
    suffix += ALPHABET[bytes[i] % ALPHABET.length];
  }
  return 'IC3-' + suffix;
}

function readSchoolIds(value: unknown): string[] {
  if (!Array.isArray(value) || value.length < 1 || value.length > 200 || !value.every(uuid)) {
    throw new ApiError(400, 'Hãy chọn ít nhất 1 trường/cơ sở hợp lệ.');
  }
  return [...new Set(value.map(v => v.toLowerCase()))];
}

export function registerUsers(app: Hono, { db, config }: { db: ApiDb; config: ApiConfig }) {
  async function hash(c: Context) {
    const token = requestSessionToken(c.req.raw);
    if (!token) throw new ApiError(401, 'Bạn cần đăng nhập lại.');
    return tokenHash(token);
  }

  app.get('/api/teacher/users', async c => {
    return c.json(await db.rpc('teacher_users_list', { p_token_hash: await hash(c) }));
  });

  app.post('/api/teacher/users', async c => {
    const input = await readTeacherBody(c);
    const allowed = ['username', 'displayName', 'role', 'schoolIds', 'schoolId', 'password'];
    if (Object.keys(input).some(key => !allowed.includes(key))) {
      throw new ApiError(400, 'Thông tin tài khoản chưa hợp lệ.');
    }
    const username = typeof input.username === 'string' ? input.username.trim() : '';
    if (!/^[a-zA-Z0-9._-]{3,80}$/.test(username)) {
      throw new ApiError(400, 'Tên đăng nhập gồm 3–80 ký tự chữ, số, dấu chấm, gạch ngang hoặc gạch dưới.');
    }
    const displayName = typeof input.displayName === 'string' ? clean(input.displayName) : '';
    if (!displayName || displayName.length > 120) {
      throw new ApiError(400, 'Họ tên giáo viên từ 1 đến 120 ký tự.');
    }
    const role = input.role === undefined ? 'teacher' : input.role;
    if (role !== 'admin' && role !== 'teacher') {
      throw new ApiError(400, 'Vai trò chưa hợp lệ.');
    }
    const schoolIds = readSchoolIds(input.schoolIds);
    let schoolId = schoolIds[0];
    if ('schoolId' in input && input.schoolId !== null && input.schoolId !== '') {
      if (!uuid(input.schoolId)) throw new ApiError(400, 'Trường chính chưa hợp lệ.');
      schoolId = input.schoolId.toLowerCase();
      if (!schoolIds.includes(schoolId)) {
        throw new ApiError(400, 'Trường chính phải nằm trong danh sách trường được phân công.');
      }
    }
    let temporaryPassword = '';
    if (input.password === undefined || input.password === null || input.password === '') {
      temporaryPassword = generateTempPassword();
    } else if (typeof input.password === 'string' && input.password.length >= 8 && input.password.length <= 128) {
      temporaryPassword = input.password;
    } else {
      throw new ApiError(400, 'Mật khẩu tạm cần từ 8 đến 128 ký tự (hoặc để trống để tự sinh).');
    }
    const passwordHash = await hashSecret(temporaryPassword, config.secretPepper);
    const created = await db.rpc<{ id: string }>('teacher_user_create', {
      p_token_hash: await hash(c),
      p_input: {
        username,
        displayName,
        role,
        schoolIds,
        schoolId,
        passwordHash,
      },
    });
    return c.json({ id: created.id, username, displayName, temporaryPassword }, 201);
  });

  app.put('/api/teacher/users/:id', async c => {
    const id = c.req.param('id');
    if (!uuid(id)) throw new ApiError(400, 'Mã tài khoản chưa hợp lệ.');
    const input = await readTeacherBody(c);
    const allowed = ['displayName', 'role', 'active', 'schoolIds', 'schoolId'];
    if (Object.keys(input).some(key => !allowed.includes(key))) {
      throw new ApiError(400, 'Thông tin tài khoản chưa hợp lệ.');
    }
    const fields: Record<string, unknown> = {};
    if ('displayName' in input) {
      if (typeof input.displayName !== 'string') throw new ApiError(400, 'Họ tên giáo viên chưa hợp lệ.');
      const displayName = clean(input.displayName);
      if (!displayName || displayName.length > 120) {
        throw new ApiError(400, 'Họ tên giáo viên từ 1 đến 120 ký tự.');
      }
      fields.displayName = displayName;
    }
    if ('role' in input) {
      if (input.role !== 'admin' && input.role !== 'teacher') {
        throw new ApiError(400, 'Vai trò chưa hợp lệ.');
      }
      fields.role = input.role;
    }
    if ('active' in input) {
      if (typeof input.active !== 'boolean') throw new ApiError(400, 'Trạng thái tài khoản chưa hợp lệ.');
      fields.active = input.active;
    }
    if ('schoolIds' in input) {
      fields.schoolIds = readSchoolIds(input.schoolIds);
    }
    if ('schoolId' in input) {
      if (!uuid(input.schoolId)) throw new ApiError(400, 'Trường chính chưa hợp lệ.');
      const schoolId = input.schoolId.toLowerCase();
      if (Array.isArray(fields.schoolIds) && !fields.schoolIds.includes(schoolId)) {
        throw new ApiError(400, 'Trường chính phải nằm trong danh sách trường được phân công.');
      }
      fields.schoolId = schoolId;
    }
    if (!Object.keys(fields).length) throw new ApiError(400, 'Chưa có thông tin thay đổi.');
    return c.json(
      await db.rpc('teacher_user_update', {
        p_token_hash: await hash(c),
        p_user_id: id.toLowerCase(),
        p_input: fields,
      }),
    );
  });

  app.post('/api/teacher/users/:id/reset-password', async c => {
    const id = c.req.param('id');
    if (!uuid(id)) throw new ApiError(400, 'Mã tài khoản chưa hợp lệ.');
    const input = await readTeacherBody(c);
    let temporaryPassword = '';
    if (input.password === undefined || input.password === null || input.password === '') {
      temporaryPassword = generateTempPassword();
    } else if (typeof input.password === 'string' && input.password.length >= 8 && input.password.length <= 128) {
      temporaryPassword = input.password;
    } else {
      throw new ApiError(400, 'Mật khẩu mới cần từ 8 đến 128 ký tự (hoặc để trống để tự sinh).');
    }
    const passwordHash = await hashSecret(temporaryPassword, config.secretPepper);
    const result = await db.rpc<{ id: string }>('teacher_user_reset_password', {
      p_token_hash: await hash(c),
      p_user_id: id.toLowerCase(),
      p_password_hash: passwordHash,
    });
    return c.json({ id: result.id, temporaryPassword });
  });

  app.delete('/api/teacher/users/:id', async c => {
    const id = c.req.param('id');
    if (!uuid(id)) throw new ApiError(400, 'Mã tài khoản chưa hợp lệ.');
    await db.rpc('teacher_user_delete', {
      p_token_hash: await hash(c),
      p_user_id: id.toLowerCase(),
    });
    return c.body(null, 204);
  });
}
