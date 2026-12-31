-- Cross-topic question picking and atomic bulk deletion for teacher question bank.
begin;

create or replace function public.teacher_bank_source_questions(
  p_token_hash text,
  p_grade smallint,
  p_topic_ids text[]
)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  a jsonb;
  uid uuid;
begin
  a := public.teacher_content_actor(p_token_hash);
  uid := (a->>'id')::uuid;
  if p_grade is null or p_grade not between 3 and 5
    or p_topic_ids is null
    or cardinality(p_topic_ids) not between 1 and 100 then
    raise exception 'INVALID_INPUT';
  end if;

  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', q.id,
      'topicId', t.id,
      'subjectId', t.bank_subject_id,
      'subject', t.chude,
      'topicTitle', t.test,
      'programId', p.program_id,
      'programTitle', bp.title,
      'effectiveScope', p.effective_scope,
      'position', q.position,
      'qtype', q.qtype,
      'body', q.body,
      'options', q.options,
      'rows', q."rows",
      'answer', q.answer,
      'points', q.points,
      'image', q.image,
      'required', q.required
    ) order by t.chude, t.test, t.id, q.position)
    from public.topics t
    cross join lateral public.bank_test_policy(t.id) p
    join public.bank_programs bp on bp.id = p.program_id
    join public.questions q on q.topic_id = t.id
    where t.id = any(p_topic_ids)
      and t.khoi = p_grade
      and public.bank_test_can_read(uid, t.id)
      and q.qtype in ('mc', 'cb', 'grid', 'hot', 'match')
  ), '[]'::jsonb);
end;
$$;

create or replace function public.teacher_questions_import_from_bank(
  p_token_hash text,
  p_topic_id text,
  p_expected_version bigint,
  p_request_id uuid,
  p_fingerprint text,
  p_question_ids jsonb
)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  a jsonb;
  uid uuid;
  r public.teacher_content_receipts;
  t public.topics;
  rec record;
  src record;
  v_item jsonb;
  v_base_pos integer;
  v_idx integer := 0;
  v_new_id uuid;
  v_inserted uuid[] := '{}'::uuid[];
  v_next_version bigint;
  result jsonb;
begin
  perform pg_advisory_xact_lock(hashtextextended('bank:mutation', 0));
  a := public.teacher_content_actor(p_token_hash);
  uid := (a->>'id')::uuid;
  if p_request_id is null or p_fingerprint is null or p_fingerprint !~ '^[a-f0-9]{64}$' then
    raise exception 'INVALID_INPUT';
  end if;

  select * into r
  from public.teacher_content_receipts
  where teacher_id = uid and request_id = p_request_id
  for update;
  if found then
    if r.fingerprint <> p_fingerprint then raise exception 'CONFLICT'; end if;
    return r.result;
  end if;

  select * into t from public.topics where id = p_topic_id for update;
  if not found then raise exception 'NOT_FOUND'; end if;
  if not public.bank_test_can_edit(uid, t.id) then raise exception 'FORBIDDEN'; end if;
  if p_expected_version is null or t.content_version <> p_expected_version then
    raise exception 'CONFLICT';
  end if;

  if jsonb_typeof(p_question_ids) is distinct from 'array'
    or jsonb_array_length(p_question_ids) not between 1 and 300 then
    raise exception 'INVALID_INPUT';
  end if;

  for v_item in select value from jsonb_array_elements(p_question_ids) loop
    if jsonb_typeof(v_item) is distinct from 'string'
      or v_item#>>'{}' !~* '^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$' then
      raise exception 'INVALID_INPUT';
    end if;
  end loop;

  if (select count(distinct lower(value#>>'{}')) from jsonb_array_elements(p_question_ids))
    <> jsonb_array_length(p_question_ids) then
    raise exception 'INVALID_INPUT';
  end if;

  select coalesce(max(position) + 1, 0) into v_base_pos
  from public.questions
  where topic_id = t.id;

  for rec in
    select (e.value#>>'{}')::uuid as qid, e.ord
    from jsonb_array_elements(p_question_ids) with ordinality e(value, ord)
    order by e.ord
  loop
    select q.*, s.khoi as source_grade
    into src
    from public.questions q
    join public.topics s on s.id = q.topic_id
    where q.id = rec.qid;

    if not found then raise exception 'NOT_FOUND'; end if;
    if not public.bank_test_can_read(uid, src.topic_id) then raise exception 'FORBIDDEN'; end if;
    if src.source_grade <> t.khoi
      or src.topic_id = t.id
      or src.qtype not in ('mc', 'cb', 'grid', 'hot', 'match') then
      raise exception 'INVALID_INPUT';
    end if;

    insert into public.questions(
      topic_id, position, legacy_id, qtype, body, options, "rows", answer, points, image, required, updated_at
    )
    values(
      t.id, v_base_pos + v_idx, src.legacy_id, src.qtype, src.body, src.options, src."rows", src.answer, src.points, src.image, src.required, clock_timestamp()
    )
    returning id into v_new_id;

    v_inserted := array_append(v_inserted, v_new_id);
    v_idx := v_idx + 1;
  end loop;

  v_next_version := t.content_version + 1;
  update public.topics
  set raw_total = coalesce((select sum(points) from public.questions where topic_id = t.id), 0),
      ready = false,
      content_version = v_next_version
  where id = t.id;

  result := jsonb_build_object(
    'version', v_next_version,
    'added', cardinality(v_inserted),
    'ids', to_jsonb(v_inserted)
  );
  insert into public.teacher_content_receipts(teacher_id, request_id, fingerprint, result)
  values(uid, p_request_id, p_fingerprint, result);
  return result;
end;
$$;

create or replace function public.teacher_questions_bulk_delete(
  p_token_hash text,
  p_topic_id text,
  p_expected_version bigint,
  p_request_id uuid,
  p_fingerprint text,
  p_question_ids jsonb
)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  a jsonb;
  uid uuid;
  r public.teacher_content_receipts;
  t public.topics;
  v_item jsonb;
  v_ids uuid[];
  v_found integer;
  v_next_version bigint;
  result jsonb;
begin
  perform pg_advisory_xact_lock(hashtextextended('bank:mutation', 0));
  a := public.teacher_content_actor(p_token_hash);
  uid := (a->>'id')::uuid;
  if p_request_id is null or p_fingerprint is null or p_fingerprint !~ '^[a-f0-9]{64}$' then
    raise exception 'INVALID_INPUT';
  end if;

  select * into r
  from public.teacher_content_receipts
  where teacher_id = uid and request_id = p_request_id
  for update;
  if found then
    if r.fingerprint <> p_fingerprint then raise exception 'CONFLICT'; end if;
    return r.result;
  end if;

  select * into t from public.topics where id = p_topic_id for update;
  if not found then raise exception 'NOT_FOUND'; end if;
  if not public.bank_test_can_edit(uid, t.id) then raise exception 'FORBIDDEN'; end if;
  if p_expected_version is null or t.content_version <> p_expected_version then
    raise exception 'CONFLICT';
  end if;

  if jsonb_typeof(p_question_ids) is distinct from 'array'
    or jsonb_array_length(p_question_ids) not between 1 and 500 then
    raise exception 'INVALID_INPUT';
  end if;

  for v_item in select value from jsonb_array_elements(p_question_ids) loop
    if jsonb_typeof(v_item) is distinct from 'string'
      or v_item#>>'{}' !~* '^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$' then
      raise exception 'INVALID_INPUT';
    end if;
  end loop;

  if (select count(distinct lower(value#>>'{}')) from jsonb_array_elements(p_question_ids))
    <> jsonb_array_length(p_question_ids) then
    raise exception 'INVALID_INPUT';
  end if;

  select array_agg((value#>>'{}')::uuid) into v_ids
  from jsonb_array_elements(p_question_ids);

  select count(*) into v_found
  from public.questions
  where topic_id = t.id and id = any(v_ids);

  if v_found <> cardinality(v_ids) then
    raise exception 'NOT_FOUND';
  end if;

  -- Delete only the targeted rows so untouched rows keep their positions and valid AI caches.
  delete from public.questions
  where topic_id = t.id and id = any(v_ids);

  v_next_version := t.content_version + 1;
  update public.topics
  set raw_total = coalesce((select sum(points) from public.questions where topic_id = t.id), 0),
      ready = false,
      content_version = v_next_version
  where id = t.id;

  result := jsonb_build_object(
    'version', v_next_version,
    'deleted', v_found
  );
  insert into public.teacher_content_receipts(teacher_id, request_id, fingerprint, result)
  values(uid, p_request_id, p_fingerprint, result);
  return result;
end;
$$;

revoke all on function
  public.teacher_bank_source_questions(text, smallint, text[]),
  public.teacher_questions_import_from_bank(text, text, bigint, uuid, text, jsonb),
  public.teacher_questions_bulk_delete(text, text, bigint, uuid, text, jsonb)
from public, anon, authenticated;

grant execute on function
  public.teacher_bank_source_questions(text, smallint, text[]),
  public.teacher_questions_import_from_bank(text, text, bigint, uuid, text, jsonb),
  public.teacher_questions_bulk_delete(text, text, bigint, uuid, text, jsonb)
to service_role;

commit;
