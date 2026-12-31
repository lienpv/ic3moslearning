-- Encrypted Gemini API keys (admin global key + per-teacher personal key).
begin;

create table public.ai_api_keys (
  scope text primary key,
  user_id uuid unique references public.users(id) on delete cascade,
  key_ciphertext text not null check (key_ciphertext ~ '^ic3-aesgcm\$1\$[a-f0-9]{24}\$[a-f0-9]{32,}$'),
  key_hint text not null check (char_length(key_hint) between 4 and 40),
  updated_by uuid references public.users(id) on delete set null,
  updated_at timestamptz not null default clock_timestamp(),
  constraint ai_api_keys_scope_user_chk check (
    (scope = 'global' and user_id is null)
    or (scope = 'user:' || user_id::text and user_id is not null)
  )
);

alter table public.ai_api_keys enable row level security;
revoke all on table public.ai_api_keys from public, anon, authenticated;
grant all on table public.ai_api_keys to service_role;

create function public.ai_key_status(p_token_hash text)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  actor jsonb := public.teacher_regular_actor(p_token_hash);
  uid uuid := (actor->>'id')::uuid;
  is_admin boolean := actor->>'role' = 'admin';
  v_personal public.ai_api_keys;
  v_global public.ai_api_keys;
begin
  select * into v_personal from public.ai_api_keys where user_id = uid;
  select * into v_global from public.ai_api_keys where scope = 'global';
  return jsonb_build_object(
    'isAdmin', is_admin,
    'personal', jsonb_build_object(
      'configured', v_personal.scope is not null,
      'hint', v_personal.key_hint,
      'updatedAt', v_personal.updated_at
    ),
    'global', jsonb_build_object(
      'configured', v_global.scope is not null,
      'hint', v_global.key_hint,
      'updatedAt', v_global.updated_at
    )
  );
end;
$$;

create function public.ai_key_set(
  p_token_hash text,
  p_scope text,
  p_ciphertext text,
  p_hint text
)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  actor jsonb := public.teacher_regular_actor(p_token_hash);
  uid uuid := (actor->>'id')::uuid;
  is_admin boolean := actor->>'role' = 'admin';
  v_scope text;
  v_user_id uuid;
begin
  if p_scope is null or p_scope not in ('personal', 'global') then
    raise exception 'INVALID_INPUT';
  end if;
  if p_scope = 'global' and not is_admin then
    raise exception 'FORBIDDEN';
  end if;

  if p_scope = 'global' then
    v_scope := 'global';
    v_user_id := null;
  else
    v_scope := 'user:' || uid::text;
    v_user_id := uid;
  end if;

  if p_ciphertext is null then
    delete from public.ai_api_keys where scope = v_scope;
  else
    if p_ciphertext !~ '^ic3-aesgcm\$1\$[a-f0-9]{24}\$[a-f0-9]{32,}$'
      or p_hint is null
      or char_length(p_hint) not between 4 and 40 then
      raise exception 'INVALID_INPUT';
    end if;
    insert into public.ai_api_keys(scope, user_id, key_ciphertext, key_hint, updated_by, updated_at)
    values (v_scope, v_user_id, p_ciphertext, p_hint, uid, clock_timestamp())
    on conflict (scope) do update set
      key_ciphertext = excluded.key_ciphertext,
      key_hint = excluded.key_hint,
      updated_by = excluded.updated_by,
      updated_at = excluded.updated_at;
  end if;

  return public.ai_key_status(p_token_hash);
end;
$$;

create function public.ai_key_resolve_for_actor(p_token_hash text)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  actor jsonb := public.teacher_regular_actor(p_token_hash);
  uid uuid := (actor->>'id')::uuid;
begin
  return jsonb_build_object(
    'personalCiphertext', (select key_ciphertext from public.ai_api_keys where user_id = uid),
    'globalCiphertext', (select key_ciphertext from public.ai_api_keys where scope = 'global')
  );
end;
$$;

create or replace function public.ai_worker_claim(p_daily_limit integer default 18)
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
    'startedBy', v_run.started_by,
    'personalKeyCiphertext', (select key_ciphertext from public.ai_api_keys where user_id = v_run.started_by),
    'globalKeyCiphertext', (select key_ciphertext from public.ai_api_keys where scope = 'global'),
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

do $$
declare
  f regprocedure;
begin
  foreach f in array array[
    'public.ai_key_status(text)'::regprocedure,
    'public.ai_key_set(text,text,text,text)'::regprocedure,
    'public.ai_key_resolve_for_actor(text)'::regprocedure,
    'public.ai_worker_claim(integer)'::regprocedure
  ] loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end;
$$;

commit;
