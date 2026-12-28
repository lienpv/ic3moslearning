-- AI explanations, usage tracking, job queue, and worker RPCs (AI-04..07).
begin;

create table public.ai_explanations (
  question_id uuid primary key references public.questions(id) on delete cascade,
  summary text not null default '',
  detail text not null,
  answer text not null default '',
  model text not null,
  version_hash text not null,
  created_at timestamptz not null default clock_timestamp()
);

create table public.ai_usage (
  day date primary key,
  calls integer not null default 0 check (calls >= 0)
);

create table public.ai_runs (
  topic_id text primary key references public.topics(id) on delete cascade,
  state text not null check (state in ('running', 'paused', 'done')),
  paused_reason text check (paused_reason is null or paused_reason in ('quota', 'busy', 'error', 'stopped')),
  last_error text,
  started_by uuid references public.users(id) on delete set null,
  updated_at timestamptz not null default clock_timestamp()
);

create table public.ai_jobs (
  question_id uuid primary key references public.questions(id) on delete cascade,
  topic_id text not null references public.topics(id) on delete cascade,
  version_hash text not null,
  state text not null default 'pending' check (state in ('pending', 'running', 'done', 'failed')),
  next_run_at timestamptz not null default clock_timestamp(),
  lease_until timestamptz,
  retries integer not null default 0 check (retries >= 0),
  last_error text,
  updated_at timestamptz not null default clock_timestamp()
);
create index ai_jobs_topic_state_idx on public.ai_jobs(topic_id, state, next_run_at);

alter table public.ai_explanations enable row level security;
alter table public.ai_usage enable row level security;
alter table public.ai_runs enable row level security;
alter table public.ai_jobs enable row level security;

revoke all on table public.ai_explanations, public.ai_usage, public.ai_runs, public.ai_jobs from public, anon, authenticated;
grant all on table public.ai_explanations, public.ai_usage, public.ai_runs, public.ai_jobs to service_role;

create function public.ai_teacher_settings(p_token_hash text, p_daily_limit integer default 18)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  actor jsonb := public.teacher_regular_actor(p_token_hash);
  sid uuid := (actor->>'schoolId')::uuid;
  s public.schools;
  today date := (clock_timestamp() at time zone 'Asia/Ho_Chi_Minh')::date;
  used integer := 0;
begin
  select * into strict s from public.schools where id = sid;
  select coalesce(calls, 0) into used from public.ai_usage where day = today;
  return jsonb_build_object(
    'enabled', s.ai_enabled,
    'examEnabled', s.exam_enabled,
    'used', used,
    'limit', greatest(1, coalesce(p_daily_limit, 18))
  );
end;
$$;

create function public.ai_teacher_topics(p_token_hash text, p_khoi smallint default null)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  actor jsonb := public.teacher_regular_actor(p_token_hash);
  uid uuid := (actor->>'id')::uuid;
  is_admin boolean := actor->>'role' = 'admin';
begin
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', t.id,
      'grade', t.khoi,
      'subject', t.chude,
      'title', t.test,
      'kind', t.kind,
      'canRun', is_admin or public.bank_test_can_edit(uid, t.id),
      'total', (select count(*) from public.questions q where q.topic_id = t.id),
      'done', (
        select count(*)
        from public.questions q
        join public.ai_explanations e on e.question_id = q.id
        where q.topic_id = t.id and e.version_hash = public.question_content_hash(q)
      ),
      'run', (
        select jsonb_build_object(
          'state', r.state,
          'pausedReason', r.paused_reason,
          'lastError', r.last_error,
          'updatedAt', r.updated_at
        )
        from public.ai_runs r where r.topic_id = t.id
      )
    ) order by t.khoi, t.chude, t.test, t.id)
    from public.topics t
    where public.bank_test_can_read(uid, t.id)
      and (p_khoi is null or t.khoi = p_khoi)
  ), '[]'::jsonb);
end;
$$;

create function public.ai_teacher_run_status(p_token_hash text, p_topic_id text)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  actor jsonb := public.teacher_regular_actor(p_token_hash);
  uid uuid := (actor->>'id')::uuid;
  t public.topics;
  r public.ai_runs;
  v_total integer;
  v_done integer;
begin
  select * into t from public.topics where id = p_topic_id;
  if t.id is null then raise exception 'NOT_FOUND'; end if;
  if not public.bank_test_can_read(uid, t.id) then raise exception 'FORBIDDEN'; end if;
  select * into r from public.ai_runs where topic_id = t.id;
  select count(*) into v_total from public.questions q where q.topic_id = t.id;
  select count(*) into v_done
    from public.questions q
    join public.ai_explanations e on e.question_id = q.id
    where q.topic_id = t.id and e.version_hash = public.question_content_hash(q);
  return jsonb_build_object(
    'topicId', t.id,
    'total', v_total,
    'done', v_done,
    'state', coalesce(r.state, case when v_total > 0 and v_done >= v_total then 'done' else 'paused' end),
    'pausedReason', r.paused_reason,
    'lastError', r.last_error,
    'updatedAt', r.updated_at
  );
end;
$$;

create function public.ai_teacher_run_start(p_token_hash text, p_topic_id text)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  actor jsonb := public.teacher_regular_actor(p_token_hash);
  uid uuid := (actor->>'id')::uuid;
  is_admin boolean := actor->>'role' = 'admin';
  t public.topics;
  v_active text;
  v_queued integer := 0;
begin
  perform pg_advisory_xact_lock(hashtextextended('ai:run', 0));
  select * into t from public.topics where id = p_topic_id for share;
  if t.id is null then raise exception 'NOT_FOUND'; end if;
  if not (is_admin or public.bank_test_can_edit(uid, t.id)) then raise exception 'FORBIDDEN'; end if;

  select topic_id into v_active from public.ai_runs where state = 'running' and topic_id <> t.id limit 1;
  if v_active is not null then raise exception 'AI_RUN_ACTIVE'; end if;

  delete from public.ai_jobs j
  where j.topic_id = t.id
    and not exists(select 1 from public.questions q where q.id = j.question_id);

  insert into public.ai_jobs(question_id, topic_id, version_hash, state, next_run_at, lease_until, retries, last_error, updated_at)
  select q.id, t.id, public.question_content_hash(q), 'pending', clock_timestamp(), null, 0, null, clock_timestamp()
  from public.questions q
  where q.topic_id = t.id
    and not exists(
      select 1 from public.ai_explanations e
      where e.question_id = q.id and e.version_hash = public.question_content_hash(q)
    )
  on conflict (question_id) do update set
    version_hash = excluded.version_hash,
    state = 'pending',
    next_run_at = clock_timestamp(),
    lease_until = null,
    retries = 0,
    last_error = null,
    updated_at = clock_timestamp();

  get diagnostics v_queued = row_count;

  if v_queued = 0 then
    insert into public.ai_runs(topic_id, state, paused_reason, last_error, started_by, updated_at)
    values (t.id, 'done', null, null, uid, clock_timestamp())
    on conflict (topic_id) do update set state = 'done', paused_reason = null, last_error = null, started_by = uid, updated_at = clock_timestamp();
  else
    insert into public.ai_runs(topic_id, state, paused_reason, last_error, started_by, updated_at)
    values (t.id, 'running', null, null, uid, clock_timestamp())
    on conflict (topic_id) do update set state = 'running', paused_reason = null, last_error = null, started_by = uid, updated_at = clock_timestamp();
  end if;

  return public.ai_teacher_run_status(p_token_hash, t.id);
end;
$$;

create function public.ai_teacher_run_stop(p_token_hash text, p_topic_id text)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  actor jsonb := public.teacher_regular_actor(p_token_hash);
  uid uuid := (actor->>'id')::uuid;
  is_admin boolean := actor->>'role' = 'admin';
  t public.topics;
begin
  perform pg_advisory_xact_lock(hashtextextended('ai:run', 0));
  select * into t from public.topics where id = p_topic_id;
  if t.id is null then raise exception 'NOT_FOUND'; end if;
  if not (is_admin or public.bank_test_can_edit(uid, t.id)) then raise exception 'FORBIDDEN'; end if;

  update public.ai_runs
  set state = 'paused', paused_reason = 'stopped', updated_at = clock_timestamp()
  where topic_id = t.id and state = 'running';

  update public.ai_jobs
  set state = 'pending', lease_until = null, updated_at = clock_timestamp()
  where topic_id = t.id and state = 'running';

  return public.ai_teacher_run_status(p_token_hash, t.id);
end;
$$;

create function public.ai_worker_claim(p_daily_limit integer default 18)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_today date := (clock_timestamp() at time zone 'Asia/Ho_Chi_Minh')::date;
  v_limit integer := greatest(1, coalesce(p_daily_limit, 18));
  v_used integer := 0;
  v_run public.ai_runs;
  v_job public.ai_jobs;
  v_q public.questions;
begin
  perform pg_advisory_xact_lock(hashtextextended('ai:run', 0));

  -- Mark expired leases as paused/error so teachers can resume cleanly.
  update public.ai_runs r
  set state = 'paused', paused_reason = 'error', last_error = 'Tác vụ AI bị gián đoạn; bấm Tạo lời giải để tiếp tục.', updated_at = clock_timestamp()
  where r.state = 'running'
    and exists(select 1 from public.ai_jobs j where j.topic_id = r.topic_id and j.state = 'running' and j.lease_until < clock_timestamp());

  update public.ai_jobs
  set state = 'pending', lease_until = null, updated_at = clock_timestamp()
  where state = 'running' and lease_until < clock_timestamp();

  select * into v_run from public.ai_runs where state = 'running' order by updated_at asc limit 1;
  if not found then
    return jsonb_build_object('claimed', false, 'reason', 'idle');
  end if;

  select * into v_job
  from public.ai_jobs j
  where j.topic_id = v_run.topic_id and j.state = 'pending' and j.next_run_at <= clock_timestamp()
  order by j.updated_at asc, j.question_id asc
  limit 1;

  if not found then
    if not exists(select 1 from public.ai_jobs j where j.topic_id = v_run.topic_id and j.state in ('pending', 'running')) then
      update public.ai_runs set state = 'done', paused_reason = null, last_error = null, updated_at = clock_timestamp() where topic_id = v_run.topic_id;
    end if;
    return jsonb_build_object('claimed', false, 'reason', 'waiting');
  end if;

  -- Reserve daily usage slot BEFORE any outbound Gemini call.
  insert into public.ai_usage(day, calls) values (v_today, 0) on conflict (day) do nothing;
  select calls into v_used from public.ai_usage where day = v_today for update;
  if v_used >= v_limit then
    update public.ai_runs set state = 'paused', paused_reason = 'quota', last_error = 'Hết hạn mức hôm nay, mai bấm chạy tiếp', updated_at = clock_timestamp() where topic_id = v_run.topic_id;
    return jsonb_build_object('claimed', false, 'reason', 'quota');
  end if;

  select * into v_q from public.questions where id = v_job.question_id;
  if not found then
    delete from public.ai_jobs where question_id = v_job.question_id;
    return jsonb_build_object('claimed', false, 'reason', 'missing_question');
  end if;

  if exists(select 1 from public.ai_explanations e where e.question_id = v_q.id and e.version_hash = public.question_content_hash(v_q)) then
    update public.ai_jobs set state = 'done', lease_until = null, updated_at = clock_timestamp() where question_id = v_q.id;
    return jsonb_build_object('claimed', false, 'reason', 'already_done');
  end if;

  update public.ai_usage set calls = calls + 1 where day = v_today;
  update public.ai_jobs
  set state = 'running',
      version_hash = public.question_content_hash(v_q),
      lease_until = clock_timestamp() + interval '120 seconds',
      updated_at = clock_timestamp()
  where question_id = v_q.id
  returning * into v_job;

  return jsonb_build_object(
    'claimed', true,
    'topicId', v_run.topic_id,
    'questionId', v_q.id,
    'versionHash', v_job.version_hash,
    'retries', v_job.retries,
    'question', jsonb_build_object(
      'id', v_q.id,
      'qtype', v_q.qtype,
      'body', v_q.body,
      'image', v_q.image,
      'options', v_q.options,
      'rows', v_q."rows",
      'answer', v_q.answer,
      'points', v_q.points
    )
  );
end;
$$;

create function public.ai_worker_complete(
  p_question_id uuid,
  p_version_hash text,
  p_summary text,
  p_detail text,
  p_answer text,
  p_model text
)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_q public.questions;
  v_topic text;
begin
  perform pg_advisory_xact_lock(hashtextextended('ai:run', 0));
  select * into v_q from public.questions where id = p_question_id;
  if not found then
    return jsonb_build_object('saved', false, 'reason', 'missing_question');
  end if;
  v_topic := v_q.topic_id;
  if public.question_content_hash(v_q) is distinct from p_version_hash then
    update public.ai_jobs set state = 'failed', lease_until = null, last_error = 'Câu hỏi đã thay đổi khi đang tạo lời giải.', updated_at = clock_timestamp() where question_id = p_question_id;
    return jsonb_build_object('saved', false, 'reason', 'stale_version');
  end if;

  insert into public.ai_explanations(question_id, summary, detail, answer, model, version_hash, created_at)
  values (p_question_id, coalesce(p_summary, ''), coalesce(p_detail, ''), coalesce(p_answer, ''), coalesce(p_model, 'gemini'), p_version_hash, clock_timestamp())
  on conflict (question_id) do update set
    summary = excluded.summary,
    detail = excluded.detail,
    answer = excluded.answer,
    model = excluded.model,
    version_hash = excluded.version_hash,
    created_at = clock_timestamp();

  update public.ai_jobs set state = 'done', lease_until = null, last_error = null, updated_at = clock_timestamp() where question_id = p_question_id;

  if not exists(select 1 from public.ai_jobs where topic_id = v_topic and state in ('pending', 'running')) then
    update public.ai_runs set state = 'done', paused_reason = null, last_error = null, updated_at = clock_timestamp() where topic_id = v_topic;
  end if;

  return jsonb_build_object('saved', true);
end;
$$;

create function public.ai_worker_fail(
  p_question_id uuid,
  p_kind text,
  p_error text,
  p_next_run_at timestamptz default null
)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_job public.ai_jobs;
  v_retries integer;
begin
  perform pg_advisory_xact_lock(hashtextextended('ai:run', 0));
  select * into v_job from public.ai_jobs where question_id = p_question_id;
  if not found then return jsonb_build_object('ok', false); end if;

  if p_kind = 'quota' then
    update public.ai_jobs set state = 'pending', lease_until = null, last_error = p_error, updated_at = clock_timestamp() where question_id = p_question_id;
    update public.ai_runs set state = 'paused', paused_reason = 'quota', last_error = p_error, updated_at = clock_timestamp() where topic_id = v_job.topic_id;
  elsif p_kind in ('rate', 'busy') then
    v_retries := v_job.retries + 1;
    if v_retries >= 3 then
      update public.ai_jobs set state = 'pending', retries = v_retries, lease_until = null, last_error = p_error, updated_at = clock_timestamp() where question_id = p_question_id;
      update public.ai_runs set state = 'paused', paused_reason = case when p_kind = 'busy' then 'busy' else 'error' end, last_error = p_error, updated_at = clock_timestamp() where topic_id = v_job.topic_id;
    else
      update public.ai_jobs
      set state = 'pending',
          retries = v_retries,
          lease_until = null,
          next_run_at = coalesce(p_next_run_at, clock_timestamp() + interval '60 seconds'),
          last_error = p_error,
          updated_at = clock_timestamp()
      where question_id = p_question_id;
    end if;
  elsif p_kind = 'nokey' then
    update public.ai_jobs set state = 'pending', lease_until = null, last_error = p_error, updated_at = clock_timestamp() where question_id = p_question_id;
    update public.ai_runs set state = 'paused', paused_reason = 'error', last_error = p_error, updated_at = clock_timestamp() where topic_id = v_job.topic_id;
  else
    update public.ai_jobs set state = 'failed', lease_until = null, last_error = p_error, updated_at = clock_timestamp() where question_id = p_question_id;
    if not exists(select 1 from public.ai_jobs where topic_id = v_job.topic_id and state in ('pending', 'running')) then
      update public.ai_runs set state = 'paused', paused_reason = 'error', last_error = p_error, updated_at = clock_timestamp() where topic_id = v_job.topic_id;
    end if;
  end if;

  return jsonb_build_object('ok', true);
end;
$$;

create function public.ai_student_available_questions(p_token_hash text, p_attempt_id uuid)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  actor jsonb := public.student_actor(p_token_hash);
  cid uuid := (actor->>'classId')::uuid;
  a public.attempts;
  v_snap jsonb;
begin
  if not coalesce((public.class_learning_policy(cid)->>'ai')::boolean, false) then
    return '[]'::jsonb;
  end if;
  select * into a from public.attempts where id = p_attempt_id;
  if a.id is null or a.student_id <> (actor->>'id')::uuid or a.class_id <> cid then
    return '[]'::jsonb;
  end if;
  select question_snapshot into v_snap from public.topic_versions where id = a.version_id;
  if v_snap is null then return '[]'::jsonb; end if;

  return coalesce((
    select jsonb_agg(sq->>'id')
    from jsonb_array_elements(coalesce(v_snap->'questions', '[]'::jsonb)) sq
    join public.ai_explanations e
      on e.question_id = (sq->>'id')::uuid
      and e.version_hash = sq->>'contentHash'
  ), '[]'::jsonb);
end;
$$;

create function public.ai_student_explanation(p_token_hash text, p_question_id uuid, p_attempt_id uuid)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  actor jsonb := public.student_actor(p_token_hash);
  cid uuid := (actor->>'classId')::uuid;
  a public.attempts;
  v_snap jsonb;
  v_hash text;
  v_exp public.ai_explanations;
begin
  if not coalesce((public.class_learning_policy(cid)->>'ai')::boolean, false) then
    raise exception 'AI_LOCKED';
  end if;
  select * into a from public.attempts where id = p_attempt_id;
  if a.id is null or a.student_id <> (actor->>'id')::uuid or a.class_id <> cid then
    raise exception 'NOT_FOUND';
  end if;
  select question_snapshot into v_snap from public.topic_versions where id = a.version_id;
  if v_snap is null then raise exception 'NOT_FOUND'; end if;
  select sq->>'contentHash' into v_hash
  from jsonb_array_elements(coalesce(v_snap->'questions', '[]'::jsonb)) sq
  where sq->>'id' = p_question_id::text
  limit 1;
  if v_hash is null then raise exception 'NOT_FOUND'; end if;

  select * into v_exp from public.ai_explanations where question_id = p_question_id and version_hash = v_hash;
  if not found then raise exception 'NOT_FOUND'; end if;

  return jsonb_build_object(
    'summary', v_exp.summary,
    'detail', v_exp.detail,
    'answer', v_exp.answer
  );
end;
$$;

do $$
declare
  f regprocedure;
begin
  foreach f in array array[
    'public.ai_teacher_settings(text,integer)'::regprocedure,
    'public.ai_teacher_topics(text,smallint)'::regprocedure,
    'public.ai_teacher_run_status(text,text)'::regprocedure,
    'public.ai_teacher_run_start(text,text)'::regprocedure,
    'public.ai_teacher_run_stop(text,text)'::regprocedure,
    'public.ai_worker_claim(integer)'::regprocedure,
    'public.ai_worker_complete(uuid,text,text,text,text,text)'::regprocedure,
    'public.ai_worker_fail(uuid,text,text,timestamptz)'::regprocedure,
    'public.ai_student_available_questions(text,uuid)'::regprocedure,
    'public.ai_student_explanation(text,uuid,uuid)'::regprocedure
  ] loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end;
$$;

commit;
