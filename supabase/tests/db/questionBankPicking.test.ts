import { afterAll, beforeAll, expect, it } from 'vitest';
import { localTestPool } from '../api/helpers/testDb';
import { createApi } from '../../functions/api/app';
import type { ApiDb } from '../../functions/_shared/db';
import { randomToken, tokenHash } from '../../functions/_shared/session';

const pool = localTestPool();
const origin = 'http://localhost:5173';
const db: ApiDb = {
  async rpc<T>(name: string, args: Record<string, unknown>): Promise<T> {
    const keys = Object.keys(args);
    const values = keys.map(key => (args[key] !== null && typeof args[key] === 'object' ? JSON.stringify(args[key]) : args[key]));
    return (
      await pool.query(
        `select public.${name}(${keys.map((key, index) => `${key}=>$${index + 1}`).join(',')}) value`,
        values
      )
    ).rows[0].value;
  },
};
const app = createApi({
  db,
  config: { appOrigin: origin, secretPepper: process.env.SECRET_PEPPER!, supabaseUrl: 'unused', serviceRoleKey: 'unused' },
});

let school: string, teacher: string, other: string, cookie: string;
let sharedG4: string, sharedG5: string, foreignG4: string, targetG4: string;
let qSharedMc: string, qSharedCb: string, qOtherGrade: string, qForeign: string;

const call = (method: string, path: string, body?: unknown, auth = cookie) =>
  app.request(origin + path, {
    method,
    headers: { Origin: origin, Cookie: auth, 'Content-Type': 'application/json' },
    ...(method === 'GET' ? {} : { body: JSON.stringify(body ?? {}) }),
  });

beforeAll(async () => {
  school = (await pool.query("insert into public.schools(name)values('Synthetic bank pick')returning id")).rows[0].id;
  teacher = (
    await pool.query(
      "insert into public.users(school_id,username,password_hash,display_name,role,must_change_password)values($1,$2,'unused','Picker teacher','teacher',false)returning id",
      [school, 'picker-' + crypto.randomUUID()]
    )
  ).rows[0].id;
  other = (
    await pool.query(
      "insert into public.users(school_id,username,password_hash,display_name,role,must_change_password)values($1,$2,'unused','Other picker','teacher',false)returning id",
      [school, 'picker-other-' + crypto.randomUUID()]
    )
  ).rows[0].id;

  const token = randomToken();
  await pool.query(
    "insert into public.app_sessions(token_hash,kind,user_id,expires_at)values($1,'teacher',$2,now()+interval '1 hour')",
    [await tokenHash(token), teacher]
  );
  cookie = 'ic3_session=' + token;

  sharedG4 = 'PICK-SG4-' + crypto.randomUUID();
  sharedG5 = 'PICK-SG5-' + crypto.randomUUID();
  foreignG4 = 'PICK-FG4-' + crypto.randomUUID();

  await pool.query(
    "insert into public.topics(id,khoi,chude,test,kind,owner_id,ready)values($1,4,'Chủ đề 1','Đề hệ thống 4','shared',null,true)",
    [sharedG4]
  );
  await pool.query(
    "insert into public.topics(id,khoi,chude,test,kind,owner_id,ready)values($1,5,'Chủ đề 5','Đề hệ thống 5','shared',null,true)",
    [sharedG5]
  );
  await pool.query(
    "insert into public.topics(id,khoi,chude,test,kind,owner_id,ready)values($1,4,'Riêng','Đề người khác','teacher',$2,false)",
    [foreignG4, other]
  );

  qSharedMc = (
    await pool.query(
      "insert into public.questions(topic_id,position,qtype,body,options,answer,points,required)values($1,0,'mc','Câu MC','[{\"text\":\"A\"},{\"text\":\"B\"}]','[0]',1,true)returning id",
      [sharedG4]
    )
  ).rows[0].id;
  qSharedCb = (
    await pool.query(
      "insert into public.questions(topic_id,position,qtype,body,options,answer,points,required)values($1,1,'cb','Câu CB','[{\"text\":\"X\"},{\"text\":\"Y\"}]','[0,1]',2.5,true)returning id",
      [sharedG4]
    )
  ).rows[0].id;
  qOtherGrade = (
    await pool.query(
      "insert into public.questions(topic_id,position,qtype,body,options,answer,points,required)values($1,0,'mc','Câu Khối 5','[{\"text\":\"1\"},{\"text\":\"2\"}]','[1]',3,true)returning id",
      [sharedG5]
    )
  ).rows[0].id;
  qForeign = (
    await pool.query(
      "insert into public.questions(topic_id,position,qtype,body,options,answer,points,required)values($1,0,'mc','Câu riêng khác','[{\"text\":\"1\"},{\"text\":\"2\"}]','[0]',1,true)returning id",
      [foreignG4]
    )
  ).rows[0].id;

  const created = await call('POST', '/api/teacher/topics', {
    requestId: crypto.randomUUID(),
    khoi: 4,
    chude: 'Ôn tập',
    test: 'Tổng hợp 1',
  });
  expect(created.status).toBe(201);
  targetG4 = ((await created.json()) as { id: string }).id;
});

afterAll(async () => {
  await pool.query('delete from public.questions where topic_id = any($1)', [[targetG4, sharedG4, sharedG5, foreignG4]]);
  await pool.query('delete from public.topics where id = any($1)', [[targetG4, sharedG4, sharedG5, foreignG4]]);
  await pool.query('delete from public.teacher_content_receipts where teacher_id in ($1, $2)', [teacher, other]);
  await pool.query('delete from public.app_sessions where user_id in ($1, $2)', [teacher, other]);
  await pool.query('delete from public.users where id in ($1, $2)', [teacher, other]);
  await pool.query('delete from public.schools where id = $1', [school]);
  await pool.end();
});

it('loads only readable same-grade source questions', async () => {
  const res = await call('POST', '/api/teacher/question-bank/source-questions', {
    grade: 4,
    topicIds: [sharedG4, sharedG5, foreignG4],
  });
  expect(res.status).toBe(200);
  const data = (await res.json()) as { questions: { id: string; qtype: string }[] };
  expect(data.questions.map(q => q.id)).toEqual([qSharedMc, qSharedCb]);
});

it('imports questions independently with idempotency, version checks, and grade/permission guards', async () => {
  const badGrade = await call('POST', `/api/teacher/topics/${targetG4}/questions/import-bank`, {
    requestId: crypto.randomUUID(),
    version: 1,
    questionIds: [qOtherGrade],
  });
  expect(badGrade.status).toBe(400);

  const badPerm = await call('POST', `/api/teacher/topics/${targetG4}/questions/import-bank`, {
    requestId: crypto.randomUUID(),
    version: 1,
    questionIds: [qForeign],
  });
  expect(badPerm.status).toBe(403);

  const reqId = crypto.randomUUID();
  const payload = { requestId: reqId, version: 1, questionIds: [qSharedCb, qSharedMc] };
  const first = await call('POST', `/api/teacher/topics/${targetG4}/questions/import-bank`, payload);
  expect(first.status).toBe(201);
  const r1 = (await first.json()) as { version: number; added: number; ids: string[] };
  expect(r1.added).toBe(2);
  expect(r1.version).toBe(2);
  expect(r1.ids).toHaveLength(2);
  expect(r1.ids).not.toContain(qSharedCb);

  // Replay returns identical result
  const replay = await call('POST', `/api/teacher/topics/${targetG4}/questions/import-bank`, payload);
  expect(replay.status).toBe(201);
  expect(await replay.json()).toEqual(r1);

  // Conflict when reusing requestId with different payload
  const conflict = await call('POST', `/api/teacher/topics/${targetG4}/questions/import-bank`, {
    requestId: reqId,
    version: 1,
    questionIds: [qSharedMc],
  });
  expect(conflict.status).toBe(409);

  // Target total points and order preserved; source untouched
  const targetRow = (await pool.query('select raw_total, ready from public.topics where id=$1', [targetG4])).rows[0];
  expect(Number(targetRow.raw_total)).toBe(3.5);
  expect(targetRow.ready).toBe(false);

  const loaded = (await (await call('GET', `/api/teacher/topics/${targetG4}/questions`)).json()) as {
    version: number;
    questions: { id: string; body: string }[];
  };
  expect(loaded.questions.map(q => q.body)).toEqual(['Câu CB', 'Câu MC']);

  // Bulk delete rejects foreign question IDs
  const foreignDel = await call('POST', `/api/teacher/topics/${targetG4}/questions/bulk-delete`, {
    requestId: crypto.randomUUID(),
    version: loaded.version,
    ids: [qSharedMc],
  });
  expect(foreignDel.status).toBe(404);

  // Bulk delete removes target questions and recalculates raw_total
  const delReq = crypto.randomUUID();
  const delRes = await call('POST', `/api/teacher/topics/${targetG4}/questions/bulk-delete`, {
    requestId: delReq,
    version: loaded.version,
    ids: [r1.ids[0]],
  });
  expect(delRes.status).toBe(200);
  const delJson = (await delRes.json()) as { version: number; deleted: number };
  expect(delJson.deleted).toBe(1);

  const afterDel = (await pool.query('select raw_total from public.topics where id=$1', [targetG4])).rows[0];
  expect(Number(afterDel.raw_total)).toBe(1);

  // Source topic remains untouched
  const srcCount = (await pool.query('select count(*)::int as c from public.questions where topic_id=$1', [sharedG4])).rows[0].c;
  expect(srcCount).toBe(2);
});
