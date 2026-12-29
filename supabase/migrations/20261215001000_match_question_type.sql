-- Add 'match' (jigsaw pairing) question type to constraints, validation, readiness, and CRUD RPCs.
begin;

-- 1. Update qtype CHECK constraint on public.questions.
do $$
declare
  c record;
begin
  for c in
    select conname
    from pg_constraint
    where conrelid = 'public.questions'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) like '%qtype%'
  loop
    execute format('alter table public.questions drop constraint %I', c.conname);
  end loop;

  alter table public.questions
    add constraint questions_qtype_check
    check (qtype in ('mc', 'cb', 'grid', 'hot', 'match'));
end $$;

-- 2. Update teacher_question_valid to accept 'match'.
create or replace function public.teacher_question_valid(p_input jsonb)
returns boolean
language plpgsql immutable set search_path = ''
as $$
declare
  o jsonb;
  r jsonb;
  answer jsonb;
  row_points numeric := 0;
  options_count integer;
  answers_count integer;
  rows_count integer;
begin
  if jsonb_typeof(p_input) is distinct from 'object'
    or p_input->>'qtype' is null
    or p_input->>'qtype' not in ('mc', 'cb', 'grid', 'hot', 'match')
    or jsonb_typeof(p_input->'body') is distinct from 'string'
    or char_length(btrim(p_input->>'body')) not between 1 and 4000
    or (p_input ? 'required' and jsonb_typeof(p_input->'required') is distinct from 'boolean') then
    return false;
  end if;

  if p_input->>'qtype' = 'hot' then
    if jsonb_typeof(p_input->'image') is distinct from 'string' or btrim(p_input->>'image') = '' then
      return false;
    end if;
    if p_input ? 'rows' and jsonb_typeof(p_input->'rows') is distinct from 'null' then
      return false;
    end if;
    if p_input ? 'options' and (jsonb_typeof(p_input->'options') is distinct from 'array' or jsonb_array_length(p_input->'options') <> 0) then
      return false;
    end if;
    if jsonb_typeof(p_input->'points') is distinct from 'number'
      or (p_input->>'points')::numeric <= 0
      or (p_input->>'points')::numeric > 1000000 then
      return false;
    end if;
    return public.valid_hot_region(p_input->'answer');
  end if;

  if jsonb_typeof(p_input->'options') is distinct from 'array' then return false; end if;
  options_count := jsonb_array_length(p_input->'options');
  if options_count not between 2 and 8 then return false; end if;
  for o in select value from jsonb_array_elements(p_input->'options') loop
    if jsonb_typeof(o->'text') is distinct from 'string' or char_length(btrim(o->>'text')) not between 1 and 1000 then
      return false;
    end if;
  end loop;

  if p_input->>'qtype' = 'match' then
    if (select count(distinct value->>'text') from jsonb_array_elements(p_input->'options')) <> options_count then
      return false;
    end if;
    if jsonb_typeof(p_input->'rows') is distinct from 'array' then return false; end if;
    rows_count := jsonb_array_length(p_input->'rows');
    if rows_count not between 2 and 8 or rows_count > options_count then return false; end if;
    if p_input ? 'answer' and (jsonb_typeof(p_input->'answer') is distinct from 'array' or jsonb_array_length(p_input->'answer') <> 0) then
      return false;
    end if;
    for r in select value from jsonb_array_elements(p_input->'rows') loop
      if jsonb_typeof(r->'text') is distinct from 'string' or char_length(btrim(r->>'text')) not between 1 and 1000
        or jsonb_typeof(r->'correct') is distinct from 'string'
        or (select count(*) from jsonb_array_elements(p_input->'options') x where x->>'text' = r->>'correct') <> 1
        or jsonb_typeof(r->'points') is distinct from 'number'
        or (r->>'points')::numeric <= 0
        or (r->>'points')::numeric > 1000000 then
        return false;
      end if;
      row_points := row_points + (r->>'points')::numeric;
    end loop;
    if (select count(distinct value->>'correct') from jsonb_array_elements(p_input->'rows')) <> rows_count then
      return false;
    end if;
    if (select count(distinct value->>'text') from jsonb_array_elements(p_input->'rows')) <> rows_count then
      return false;
    end if;
    return not (p_input ? 'points') or (jsonb_typeof(p_input->'points') = 'number' and (p_input->>'points')::numeric = row_points);
  end if;

  if p_input->>'qtype' = 'grid' then
    if jsonb_typeof(p_input->'rows') is distinct from 'array' or jsonb_array_length(p_input->'rows') not between 1 and 100
      or (p_input ? 'answer' and (jsonb_typeof(p_input->'answer') is distinct from 'array' or jsonb_array_length(p_input->'answer') <> 0)) then
      return false;
    end if;
    for r in select value from jsonb_array_elements(p_input->'rows') loop
      if jsonb_typeof(r->'text') is distinct from 'string' or char_length(btrim(r->>'text')) not between 1 and 1000
        or jsonb_typeof(r->'correct') is distinct from 'string'
        or (select count(*) from jsonb_array_elements(p_input->'options') x where x->>'text' = r->>'correct') <> 1
        or jsonb_typeof(r->'points') is distinct from 'number'
        or (r->>'points')::numeric <= 0
        or (r->>'points')::numeric > 1000000 then
        return false;
      end if;
      row_points := row_points + (r->>'points')::numeric;
    end loop;
    return not (p_input ? 'points') or (jsonb_typeof(p_input->'points') = 'number' and (p_input->>'points')::numeric = row_points);
  end if;

  if p_input ? 'rows' and jsonb_typeof(p_input->'rows') is distinct from 'null' then return false; end if;
  if jsonb_typeof(p_input->'points') is distinct from 'number' or (p_input->>'points')::numeric <= 0
    or (p_input->>'points')::numeric > 1000000 or jsonb_typeof(p_input->'answer') is distinct from 'array'
    or jsonb_array_length(p_input->'answer') < 1
    or (p_input->>'qtype' = 'mc' and jsonb_array_length(p_input->'answer') <> 1) then
    return false;
  end if;
  answers_count := jsonb_array_length(p_input->'answer');
  if (select count(distinct value) from jsonb_array_elements(p_input->'answer')) <> answers_count then return false; end if;
  for answer in select value from jsonb_array_elements(p_input->'answer') loop
    if jsonb_typeof(answer) <> 'number' or answer::text !~ '^[0-9]+$' or (answer::text)::numeric >= options_count then
      return false;
    end if;
  end loop;
  return true;
end;
$$;

-- 3. Update assignment_topic_ready to accept 'match'.
create or replace function public.assignment_topic_ready(p_topic_id text)
returns boolean
language plpgsql stable security definer set search_path = ''
as $$
declare
  q public.questions;
  o jsonb;
  r jsonb;
  answer jsonb;
  has_points boolean := false;
  count_q integer := 0;
begin
  if not exists(select 1 from public.topics where id = p_topic_id and ready) then return false; end if;
  for q in select * from public.questions where topic_id = p_topic_id loop
    count_q := count_q + 1;
    if btrim(coalesce(q.body, '')) = '' then return false; end if;
    if q.qtype = 'hot' then
      if q.image is null or not public.teacher_media_path_exists(q.image) then return false; end if;
      if jsonb_typeof(q.options) is distinct from 'array' or jsonb_array_length(q.options) <> 0 then return false; end if;
      if not public.valid_hot_region(q.answer) then return false; end if;
      if q.points > 0 then has_points := true; end if;
      continue;
    end if;
    if jsonb_typeof(q.options) is distinct from 'array' or jsonb_array_length(q.options) = 0 then return false; end if;
    if q.image is not null and not public.teacher_media_path_exists(q.image) then return false; end if;
    for o in select value from jsonb_array_elements(q.options) loop
      if jsonb_typeof(o->'text') is distinct from 'string' or btrim(o->>'text') = ''
        or (o->>'image' is not null and not public.teacher_media_path_exists(o->>'image')) then
        return false;
      end if;
    end loop;
    if q.qtype = 'match' then
      if jsonb_array_length(q.options) not between 2 and 8 then return false; end if;
      if jsonb_typeof(q.rows) is distinct from 'array'
        or jsonb_array_length(q.rows) not between 2 and 8
        or jsonb_array_length(q.rows) > jsonb_array_length(q.options) then
        return false;
      end if;
      if (select count(distinct value->>'correct') from jsonb_array_elements(q.rows)) <> jsonb_array_length(q.rows) then
        return false;
      end if;
      for r in select value from jsonb_array_elements(q.rows) loop
        if jsonb_typeof(r->'text') is distinct from 'string' or btrim(r->>'text') = ''
          or jsonb_typeof(r->'correct') is distinct from 'string'
          or jsonb_typeof(r->'points') is distinct from 'number'
          or (r->>'points')::numeric <= 0
          or (select count(*) from jsonb_array_elements(q.options) opt where opt->>'text' = r->>'correct') <> 1 then
          return false;
        end if;
        has_points := true;
      end loop;
    elsif q.qtype = 'grid' then
      if jsonb_typeof(q.rows) is distinct from 'array' or jsonb_array_length(q.rows) = 0 then return false; end if;
      for r in select value from jsonb_array_elements(q.rows) loop
        if jsonb_typeof(r->'text') is distinct from 'string' or btrim(r->>'text') = ''
          or jsonb_typeof(r->'correct') is distinct from 'string'
          or jsonb_typeof(r->'points') is distinct from 'number'
          or (r->>'points')::numeric <= 0
          or (select count(*) from jsonb_array_elements(q.options) opt where opt->>'text' = r->>'correct') <> 1 then
          return false;
        end if;
        has_points := true;
      end loop;
    else
      if q.qtype not in ('mc', 'cb') or jsonb_typeof(q.answer) is distinct from 'array'
        or jsonb_array_length(q.answer) = 0 or (q.qtype = 'mc' and jsonb_array_length(q.answer) <> 1)
        or (select count(distinct value) from jsonb_array_elements(q.answer)) <> jsonb_array_length(q.answer) then
        return false;
      end if;
      for answer in select value from jsonb_array_elements(q.answer) loop
        if jsonb_typeof(answer) <> 'number' or answer::text !~ '^[0-9]+$'
          or (answer::text)::numeric >= jsonb_array_length(q.options) then
          return false;
        end if;
      end loop;
      if q.points > 0 then has_points := true; end if;
    end if;
  end loop;
  return count_q > 0 and has_points;
end;
$$;

-- 4. Update teacher_question_create and teacher_question_update (preserving bank:mutation lock + bank_test_can_edit).
create or replace function public.teacher_question_create(
  p_token_hash text,
  p_topic_id text,
  p_expected_version bigint,
  p_request_id uuid,
  p_fingerprint text,
  p_input jsonb
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  a jsonb;
  uid uuid;
  t public.topics;
  q public.questions;
  v_points numeric;
  result jsonb;
  r public.teacher_content_receipts;
begin
  perform pg_advisory_xact_lock(hashtextextended('bank:mutation', 0));
  a := public.teacher_content_actor(p_token_hash);
  uid := (a->>'id')::uuid;
  if p_request_id is null or p_fingerprint !~ '^[a-f0-9]{64}$' then raise exception 'INVALID_INPUT'; end if;
  perform pg_advisory_xact_lock(hashtextextended('question:' || uid::text || ':' || p_request_id::text, 0));
  select * into r from public.teacher_content_receipts where teacher_id = uid and request_id = p_request_id for update;
  if found then
    if r.fingerprint <> p_fingerprint then raise exception 'CONFLICT'; end if;
    return r.result;
  end if;
  select * into t from public.topics where id = p_topic_id for update;
  if not found then raise exception 'NOT_FOUND'; end if;
  if not public.bank_test_can_edit(uid, t.id) then raise exception 'FORBIDDEN'; end if;
  if p_expected_version is null or t.content_version <> p_expected_version then raise exception 'CONFLICT'; end if;
  if not public.teacher_question_valid(p_input) then raise exception 'INVALID_INPUT'; end if;
  if p_input->>'qtype' in ('grid', 'match') then
    select sum((value->>'points')::numeric) into v_points from jsonb_array_elements(p_input->'rows');
  else
    v_points := (p_input->>'points')::numeric;
  end if;
  insert into public.questions(topic_id, position, qtype, body, options, "rows", answer, points, image, required, updated_at)
  select
    t.id,
    coalesce(max(position) + 1, 0),
    p_input->>'qtype',
    p_input->>'body',
    p_input->'options',
    case when p_input->>'qtype' in ('grid', 'match') then p_input->'rows' else null end,
    case when p_input->>'qtype' in ('grid', 'match') then '[]'::jsonb else p_input->'answer' end,
    v_points,
    nullif(p_input->>'image', ''),
    coalesce((p_input->>'required')::boolean, true),
    clock_timestamp()
  from public.questions where topic_id = t.id
  returning * into q;
  update public.topics
  set raw_total = raw_total + v_points,
      ready = false,
      content_version = content_version + 1
  where id = t.id;
  result := jsonb_build_object('id', q.id, 'version', t.content_version + 1);
  insert into public.teacher_content_receipts(teacher_id, request_id, fingerprint, result)
  values (uid, p_request_id, p_fingerprint, result);
  return result;
end $$;

create or replace function public.teacher_question_update(
  p_token_hash text,
  p_question_id uuid,
  p_expected_version bigint,
  p_input jsonb
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  a jsonb;
  uid uuid;
  v_topic_id text;
  t public.topics;
  q public.questions;
  v_points numeric;
  keep_required boolean;
begin
  perform pg_advisory_xact_lock(hashtextextended('bank:mutation', 0));
  a := public.teacher_content_actor(p_token_hash);
  uid := (a->>'id')::uuid;
  select question.topic_id into v_topic_id from public.questions question where question.id = p_question_id;
  if not found then raise exception 'NOT_FOUND'; end if;
  select * into t from public.topics where id = v_topic_id for update;
  if not public.bank_test_can_edit(uid, t.id) then raise exception 'FORBIDDEN'; end if;
  if p_expected_version is null or t.content_version <> p_expected_version then raise exception 'CONFLICT'; end if;
  select * into q from public.questions where id = p_question_id for update;
  if not found then raise exception 'NOT_FOUND'; end if;
  if not public.teacher_question_valid(p_input) then raise exception 'INVALID_INPUT'; end if;
  keep_required := coalesce((p_input->>'required')::boolean, q.required);
  if p_input->>'qtype' in ('grid', 'match') then
    select sum((value->>'points')::numeric) into v_points from jsonb_array_elements(p_input->'rows');
  else
    v_points := (p_input->>'points')::numeric;
  end if;
  update public.questions
  set qtype = p_input->>'qtype',
      body = p_input->>'body',
      options = p_input->'options',
      "rows" = case when p_input->>'qtype' in ('grid', 'match') then p_input->'rows' else null end,
      answer = case when p_input->>'qtype' in ('grid', 'match') then '[]'::jsonb else p_input->'answer' end,
      points = v_points,
      image = case when p_input ? 'image' then nullif(p_input->>'image', '') else q.image end,
      required = keep_required,
      updated_at = clock_timestamp()
  where id = q.id;
  update public.topics
  set raw_total = coalesce((select sum(points) from public.questions where topic_id = t.id), 0),
      ready = false,
      content_version = content_version + 1
  where id = t.id;
  return jsonb_build_object('version', t.content_version + 1);
end $$;

revoke all on function
  public.teacher_question_valid(jsonb),
  public.assignment_topic_ready(text),
  public.teacher_question_create(text, text, bigint, uuid, text, jsonb),
  public.teacher_question_update(text, uuid, bigint, jsonb)
from public, anon, authenticated;

grant execute on function
  public.teacher_question_valid(jsonb),
  public.assignment_topic_ready(text),
  public.teacher_question_create(text, text, bigint, uuid, text, jsonb),
  public.teacher_question_update(text, uuid, bigint, jsonb)
to service_role;

commit;
