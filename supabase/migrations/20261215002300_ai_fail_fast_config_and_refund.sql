-- Fail fast on Gemini config/key errors (401/403/404), refund wasted daily quota slots,
-- and pause runs that fail repeatedly with zero generated explanations.
begin;

create or replace function public.ai_worker_fail(
  p_question_id uuid,
  p_kind text,
  p_error text,
  p_next_run_at timestamptz default null
)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_today date := (clock_timestamp() at time zone 'Asia/Ho_Chi_Minh')::date;
  v_job public.ai_jobs;
  v_retries integer;
  v_failed_count integer;
  v_done_count integer;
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
  elsif p_kind in ('config', 'nokey') then
    update public.ai_jobs set state = 'pending', lease_until = null, last_error = p_error, updated_at = clock_timestamp() where question_id = p_question_id;
    update public.ai_runs set state = 'paused', paused_reason = 'error', last_error = p_error, updated_at = clock_timestamp() where topic_id = v_job.topic_id;
    update public.ai_usage set calls = greatest(0, calls - 1) where day = v_today;
  else
    update public.ai_jobs set state = 'failed', lease_until = null, last_error = p_error, updated_at = clock_timestamp() where question_id = p_question_id;
    update public.ai_runs set last_error = p_error, updated_at = clock_timestamp() where topic_id = v_job.topic_id;
    select count(*) into v_failed_count from public.ai_jobs where topic_id = v_job.topic_id and state = 'failed';
    select count(*) into v_done_count
    from public.questions q
    join public.ai_explanations e on e.question_id = q.id
    where q.topic_id = v_job.topic_id and e.version_hash = public.question_content_hash(q);
    if not exists(select 1 from public.ai_jobs where topic_id = v_job.topic_id and state in ('pending', 'running'))
      or (v_failed_count >= 3 and v_done_count = 0) then
      update public.ai_runs set state = 'paused', paused_reason = 'error', last_error = p_error, updated_at = clock_timestamp() where topic_id = v_job.topic_id;
    end if;
  end if;

  return jsonb_build_object('ok', true);
end;
$$;

revoke all on function public.ai_worker_fail(uuid, text, text, timestamptz) from public, anon, authenticated;
grant execute on function public.ai_worker_fail(uuid, text, text, timestamptz) to service_role;

-- Refund today's wasted failed-only calls safely (only when 0 explanations were saved today).
update public.ai_usage
set calls = 0
where day = '2026-12-31'
  and not exists (
    select 1 from public.ai_explanations
    where created_at >= '2026-12-31 00:00:00+07'::timestamptz
  );

commit;
