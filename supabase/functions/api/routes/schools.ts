import type { Hono, Context } from 'hono';
import type { ApiDb } from '../../_shared/db.ts';
import { requestSessionToken, tokenHash } from '../../_shared/session.ts';
import { ApiError } from './auth.ts';
import { readTeacherBody } from './teacherInput.ts';

const uuid = (v: unknown): v is string =>
  typeof v === 'string' && /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(v);

const clean = (v: string) => v.normalize('NFC').trim().replace(/\s+/g, ' ');

function readSchoolFields(input: Record<string, unknown>, create: boolean): Record<string, unknown> {
  const allowed = ['name', 'code', 'address', 'phone', 'note', 'parentId'];
  if (Object.keys(input).some(key => !allowed.includes(key))) {
    throw new ApiError(400, 'Thông tin trường/trung tâm chưa hợp lệ.');
  }
  const out: Record<string, unknown> = {};
  if ('parentId' in input) {
    if (input.parentId === null || input.parentId === '') {
      out.parentId = null;
    } else if (uuid(input.parentId)) {
      out.parentId = input.parentId.toLowerCase();
    } else {
      throw new ApiError(400, 'Trường cha chưa hợp lệ.');
    }
  }
  if (create || 'name' in input) {
    if (typeof input.name !== 'string') throw new ApiError(400, 'Hãy nhập tên trường/trung tâm.');
    const name = clean(input.name);
    if (!name || name.length > 160) throw new ApiError(400, 'Tên trường/trung tâm từ 1 đến 160 ký tự.');
    out.name = name;
  }
  if ('code' in input) {
    if (input.code === null || input.code === '') {
      out.code = null;
    } else if (typeof input.code === 'string') {
      const code = clean(input.code);
      if (code.length > 40) throw new ApiError(400, 'Mã trường/trung tâm tối đa 40 ký tự.');
      out.code = code || null;
    } else {
      throw new ApiError(400, 'Mã trường/trung tâm chưa hợp lệ.');
    }
  }
  for (const [key, max, label] of [
    ['address', 300, 'Địa chỉ'],
    ['phone', 30, 'Số điện thoại'],
    ['note', 1000, 'Ghi chú'],
  ] as const) {
    if (key in input) {
      if (typeof input[key] !== 'string') throw new ApiError(400, `${label} chưa hợp lệ.`);
      const val = clean(input[key] as string);
      if (val.length > max) throw new ApiError(400, `${label} tối đa ${max} ký tự.`);
      out[key] = val;
    }
  }
  return out;
}

export function registerSchools(app: Hono, { db }: { db: ApiDb }) {
  async function hash(c: Context) {
    const token = requestSessionToken(c.req.raw);
    if (!token) throw new ApiError(401, 'Bạn cần đăng nhập lại.');
    return tokenHash(token);
  }

  app.get('/api/teacher/schools', async c => {
    return c.json(await db.rpc('teacher_schools_list', { p_token_hash: await hash(c) }));
  });

  app.post('/api/teacher/schools', async c => {
    const input = await readTeacherBody(c);
    const fields = readSchoolFields(input, true);
    const result = await db.rpc('teacher_school_create', {
      p_token_hash: await hash(c),
      p_input: fields,
    });
    return c.json(result, 201);
  });

  app.put('/api/teacher/schools/:id', async c => {
    const id = c.req.param('id');
    if (!uuid(id)) throw new ApiError(400, 'Mã trường/trung tâm chưa hợp lệ.');
    const input = await readTeacherBody(c);
    const fields = readSchoolFields(input, false);
    if (!Object.keys(fields).length) throw new ApiError(400, 'Chưa có thông tin thay đổi.');
    return c.json(
      await db.rpc('teacher_school_update', {
        p_token_hash: await hash(c),
        p_school_id: id.toLowerCase(),
        p_input: fields,
      }),
    );
  });

  app.delete('/api/teacher/schools/:id', async c => {
    const id = c.req.param('id');
    if (!uuid(id)) throw new ApiError(400, 'Mã trường/trung tâm chưa hợp lệ.');
    await db.rpc('teacher_school_delete', {
      p_token_hash: await hash(c),
      p_school_id: id.toLowerCase(),
    });
    return c.body(null, 204);
  });
}
