-- Hotspot (click-on-image) question validation, readiness, and content hash helper (AI-01..03).
begin;

create or replace function public.valid_hot_region(p_answer jsonb)
returns boolean
language plpgsql immutable set search_path = ''
as $$
declare
  vx numeric;
  vy numeric;
  vw numeric;
  vh numeric;
begin
  if jsonb_typeof(p_answer) is distinct from 'object' then
    return false;
  end if;
  if jsonb_typeof(p_answer->'x') is distinct from 'number'
    or jsonb_typeof(p_answer->'y') is distinct from 'number'
    or jsonb_typeof(p_answer->'w') is distinct from 'number'
    or jsonb_typeof(p_answer->'h') is distinct from 'number' then
    return false;
  end if;
  vx := (p_answer->>'x')::numeric;
  vy := (p_answer->>'y')::numeric;
  vw := (p_answer->>'w')::numeric;
  vh := (p_answer->>'h')::numeric;
  return vx >= 0 and vy >= 0 and vw > 0 and vh > 0 and vx + vw <= 100 and vy + vh <= 100;
exception when others then
  return false;
end;
$$;

create or replace function public.question_content_hash(q public.questions)
returns text
language sql immutable set search_path = ''
as $$
  select encode(sha256(convert_to(
    jsonb_build_object(
      'id', q.id,
      'qtype', q.qtype,
      'body', q.body,
      'image', q.image,
      'options', q.options,
      'rows', q."rows",
      'answer', q.answer,
      'points', q.points,
      'required', q.required
    )::text,
    'UTF8'
  )), 'hex')
$$;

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
begin
  if jsonb_typeof(p_input) is distinct from 'object'
    or p_input->>'qtype' is null or p_input->>'qtype' not in ('mc', 'cb', 'grid', 'hot')
    or jsonb_typeof(p_input->'body') is distinct from 'string'
    or char_length(btrim(p_input->>'body')) not between 1 and 4000
    or (p_input?'required' and jsonb_typeof(p_input->'required') is distinct from 'boolean') then
    return false;
  end if;

  if p_input->>'qtype' = 'hot' then
    if jsonb_typeof(p_input->'image') is distinct from 'string' or btrim(p_input->>'image') = '' then
      return false;
    end if;
    if p_input?'rows' and jsonb_typeof(p_input->'rows') is distinct from 'null' then
      return false;
    end if;
    if p_input?'options' and (jsonb_typeof(p_input->'options') is distinct from 'array' or jsonb_array_length(p_input->'options') <> 0) then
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
    if jsonb_typeof(o->'text') is distinct from 'string' or char_length(btrim(o->>'text')) not between 1 and 1000 then return false; end if;
  end loop;
  if p_input->>'qtype' = 'grid' then
    if jsonb_typeof(p_input->'rows') is distinct from 'array' or jsonb_array_length(p_input->'rows') not between 1 and 100
      or (p_input?'answer' and (jsonb_typeof(p_input->'answer') is distinct from 'array' or jsonb_array_length(p_input->'answer') <> 0)) then return false; end if;
    for r in select value from jsonb_array_elements(p_input->'rows') loop
      if jsonb_typeof(r->'text') is distinct from 'string' or char_length(btrim(r->>'text')) not between 1 and 1000
        or jsonb_typeof(r->'correct') is distinct from 'string'
        or (select count(*) from jsonb_array_elements(p_input->'options') x where x->>'text' = r->>'correct') <> 1
        or jsonb_typeof(r->'points') is distinct from 'number' or (r->>'points')::numeric <= 0
        or (r->>'points')::numeric > 1000000 then return false; end if;
      row_points := row_points + (r->>'points')::numeric;
    end loop;
    return not (p_input?'points') or (jsonb_typeof(p_input->'points') = 'number' and (p_input->>'points')::numeric = row_points);
  end if;
  if p_input?'rows' and jsonb_typeof(p_input->'rows') is distinct from 'null' then return false; end if;
  if jsonb_typeof(p_input->'points') is distinct from 'number' or (p_input->>'points')::numeric <= 0
    or (p_input->>'points')::numeric > 1000000 or jsonb_typeof(p_input->'answer') is distinct from 'array'
    or jsonb_array_length(p_input->'answer') < 1
    or (p_input->>'qtype' = 'mc' and jsonb_array_length(p_input->'answer') <> 1) then return false; end if;
  answers_count := jsonb_array_length(p_input->'answer');
  if (select count(distinct value) from jsonb_array_elements(p_input->'answer')) <> answers_count then return false; end if;
  for answer in select value from jsonb_array_elements(p_input->'answer') loop
    if jsonb_typeof(answer) <> 'number' or answer::text !~ '^[0-9]+$' or (answer::text)::numeric >= options_count then return false; end if;
  end loop;
  return true;
end;
$$;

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
        or (o->>'image' is not null and not public.teacher_media_path_exists(o->>'image')) then return false; end if;
    end loop;
    if q.qtype = 'grid' then
      if jsonb_typeof(q.rows) is distinct from 'array' or jsonb_array_length(q.rows) = 0 then return false; end if;
      for r in select value from jsonb_array_elements(q.rows) loop
        if jsonb_typeof(r->'text') is distinct from 'string' or btrim(r->>'text') = ''
          or jsonb_typeof(r->'correct') is distinct from 'string' or jsonb_typeof(r->'points') is distinct from 'number'
          or (r->>'points')::numeric <= 0
          or (select count(*) from jsonb_array_elements(q.options) opt where opt->>'text' = r->>'correct') <> 1 then return false; end if;
        has_points := true;
      end loop;
    else
      if q.qtype not in ('mc', 'cb') or jsonb_typeof(q.answer) is distinct from 'array'
        or jsonb_array_length(q.answer) = 0 or (q.qtype = 'mc' and jsonb_array_length(q.answer) <> 1)
        or (select count(distinct value) from jsonb_array_elements(q.answer)) <> jsonb_array_length(q.answer) then return false; end if;
      for answer in select value from jsonb_array_elements(q.answer) loop
        if jsonb_typeof(answer) <> 'number' or answer::text !~ '^[0-9]+$'
          or (answer::text)::numeric >= jsonb_array_length(q.options) then return false; end if;
      end loop;
      if q.points > 0 then has_points := true; end if;
    end if;
  end loop;
  return count_q > 0 and has_points;
end;
$$;

revoke all on function public.valid_hot_region(jsonb), public.question_content_hash(public.questions), public.teacher_question_valid(jsonb), public.assignment_topic_ready(text) from public, anon, authenticated;
grant execute on function public.valid_hot_region(jsonb), public.question_content_hash(public.questions), public.teacher_question_valid(jsonb), public.assignment_topic_ready(text) to service_role;

commit;
