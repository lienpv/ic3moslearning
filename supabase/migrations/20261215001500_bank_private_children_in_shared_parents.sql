-- Allow teachers to create private subjects inside readable shared/system programs
-- and private tests inside readable shared/system subjects without affecting parents
-- or exposing private children to other teachers.
begin;

-- 1. Add owner_id to bank_subjects and backfill from parent program.
alter table public.bank_subjects
  add column if not exists owner_id uuid references public.users(id) on delete cascade;

update public.bank_subjects s
set owner_id = p.owner_id
from public.bank_programs p
where p.id = s.program_id
  and s.owner_id is null
  and p.owner_id is not null;

drop index if exists public.bank_subject_name_idx;
create unique index bank_subject_name_idx
  on public.bank_subjects(program_id, owner_id, lower(btrim(title))) nulls not distinct;

create index if not exists bank_subjects_owner_idx on public.bank_subjects(owner_id);

-- 2. Update policy functions so children with a different owner remain private.
create or replace function public.bank_subject_policy(p_id uuid)
returns table(owner_id uuid, grade smallint, effective_scope text, effective_school_id uuid, program_id uuid)
language sql stable security definer set search_path='' as $$
  select
    s.owner_id,
    p.grade,
    case when s.owner_id is not distinct from p.owner_id and p.scope <> 'private' then p.scope else s.scope end,
    case when s.owner_id is not distinct from p.owner_id and p.scope <> 'private' then p.scope_school_id else s.scope_school_id end,
    p.id
  from public.bank_subjects s
  join public.bank_programs p on p.id = s.program_id
  where s.id = p_id
$$;

create or replace function public.bank_test_policy(p_id text)
returns table(owner_id uuid, grade smallint, effective_scope text, effective_school_id uuid, subject_id uuid, program_id uuid)
language sql stable security definer set search_path='' as $$
  select
    t.owner_id,
    s.grade,
    case when t.owner_id is not distinct from s.owner_id and s.effective_scope <> 'private' then s.effective_scope else t.bank_scope end,
    case when t.owner_id is not distinct from s.owner_id and s.effective_scope <> 'private' then s.effective_school_id else t.bank_scope_school_id end,
    t.bank_subject_id,
    s.program_id
  from public.topics t
  cross join lateral public.bank_subject_policy(t.bank_subject_id) s
  where t.id = p_id
$$;

-- 3. Update bank_legacy_subject to populate and scope by owner_id.
create or replace function public.bank_legacy_subject(p_owner uuid, p_grade smallint, p_title text, p_shared boolean)
returns uuid language plpgsql security definer set search_path='' as $$
declare
  pid uuid;
  sid uuid;
  caption text := 'IC3 GS6 Spark Level ' || (p_grade - 2);
begin
  perform pg_advisory_xact_lock(hashtextextended('bank:legacy:' || coalesce(p_owner::text, 'system') || ':' || p_grade, 0));
  select id into pid
  from public.bank_programs
  where owner_id is not distinct from p_owner
    and grade = p_grade
    and lower(btrim(title)) = lower(caption);
  if pid is null then
    insert into public.bank_programs(title, grade, owner_id, scope)
    values(caption, p_grade, p_owner, case when p_shared and p_owner is null then 'system' else 'private' end)
    returning id into pid;
  end if;
  select id into sid
  from public.bank_subjects
  where program_id = pid
    and owner_id is not distinct from p_owner
    and lower(btrim(title)) = lower(btrim(p_title));
  if sid is null then
    insert into public.bank_subjects(program_id, title, owner_id)
    values(pid, btrim(p_title), p_owner)
    returning id into sid;
  end if;
  return sid;
end $$;

-- 4. Update bank_attach_topic trigger to preserve a teacher's owner_id inside shared/system parents.
create or replace function public.bank_attach_topic()
returns trigger language plpgsql security definer set search_path='' as $$
declare
  p record;
  caption text;
  pid uuid;
  sid uuid;
begin
  if tg_op = 'UPDATE' and new.bank_subject_id = old.bank_subject_id and new.chude is distinct from old.chude then
    select program_id into pid from public.bank_subjects where id = old.bank_subject_id;
    select id into sid
    from public.bank_subjects
    where program_id = pid
      and owner_id is not distinct from new.owner_id
      and lower(btrim(title)) = lower(btrim(new.chude));
    if sid is null then
      insert into public.bank_subjects(program_id, title, owner_id)
      values(pid, btrim(new.chude), new.owner_id)
      returning id into sid;
    end if;
    new.bank_subject_id := sid;
  end if;
  if new.bank_subject_id is null then
    new.bank_subject_id := public.bank_legacy_subject(new.owner_id, new.khoi, new.chude, new.kind = 'shared');
  end if;
  select * into p from public.bank_subject_policy(new.bank_subject_id);
  if not found or p.grade <> new.khoi then raise exception 'INVALID_INPUT'; end if;
  select title into caption from public.bank_subjects where id = new.bank_subject_id;
  new.chude := caption;
  if new.owner_id is null and p.owner_id is not null then
    new.owner_id := p.owner_id;
  end if;
  new.kind := case
    when (new.owner_id is not distinct from p.owner_id and p.effective_scope <> 'private')
      or new.bank_scope <> 'private'
    then 'shared'
    else 'teacher'
  end;
  return new;
end $$;

-- 5. Update bank_write to allow creating private children inside readable shared/system parents.
create or replace function public.bank_write(
  p_token text,
  p_kind text,
  p_id text,
  p_version bigint,
  p_input jsonb,
  p_delete boolean default false
)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  a jsonb;
  uid uuid;
  is_admin boolean;
  p public.bank_programs;
  s public.bank_subjects;
  t public.topics;
  parent record;
  v_owner_id uuid;
  v_kind text;
  newid text;
  caption text;
begin
  a := public.teacher_content_actor(p_token);
  uid := (a->>'id')::uuid;
  is_admin := (a->>'role' = 'admin');
  perform pg_advisory_xact_lock(hashtextextended('bank:mutation', 0));
  if p_kind not in ('programs', 'subjects', 'tests') or jsonb_typeof(p_input) is distinct from 'object' then
    raise exception 'INVALID_INPUT';
  end if;
  if p_input ? 'title' and (
    jsonb_typeof(p_input->'title') <> 'string'
    or char_length(btrim(p_input->>'title')) not between 1 and case when p_kind = 'subjects' then 120 else 160 end
  ) then
    raise exception 'INVALID_INPUT';
  end if;
  if p_id is null and not (p_input ? 'title') then raise exception 'INVALID_INPUT'; end if;

  if p_kind = 'programs' then
    if p_id is not null then
      select * into p from public.bank_programs where id = p_id::uuid for update;
      if not found then raise exception 'NOT_FOUND'; end if;
      if not public.bank_program_can_edit(uid, p.id) then raise exception 'FORBIDDEN'; end if;
      if p_version is null or p.version <> p_version then raise exception 'CONFLICT'; end if;
      if p_delete then
        if exists(select 1 from public.bank_subjects where program_id = p.id) then
          raise exception 'BANK_NOT_EMPTY';
        end if;
        delete from public.bank_programs where id = p.id;
        return jsonb_build_object('id', p_id);
      end if;
      if p_input ? 'grade' and (p_input->>'grade')::smallint <> p.grade
        and exists(select 1 from public.bank_subjects where program_id = p.id) then
        raise exception 'BANK_NOT_EMPTY';
      end if;
      update public.bank_programs
      set title = coalesce(btrim(p_input->>'title'), title),
          grade = coalesce((p_input->>'grade')::smallint, grade),
          version = version + 1
      where id = p.id;
      newid := p_id;
    else
      if coalesce(p_input->>'grade', '') not in ('3', '4', '5') then raise exception 'INVALID_INPUT'; end if;
      insert into public.bank_programs(title, grade, owner_id)
      values(btrim(p_input->>'title'), (p_input->>'grade')::smallint, uid)
      returning id::text into newid;
    end if;

  elsif p_kind = 'subjects' then
    if p_id is not null then
      select * into s from public.bank_subjects where id = p_id::uuid for update;
      if not found then raise exception 'NOT_FOUND'; end if;
      if not public.bank_subject_can_edit(uid, s.id) then raise exception 'FORBIDDEN'; end if;
      if p_version is null or s.version <> p_version then raise exception 'CONFLICT'; end if;
      if p_delete then
        if exists(select 1 from public.topics where bank_subject_id = s.id) then
          raise exception 'BANK_NOT_EMPTY';
        end if;
        delete from public.bank_subjects where id = s.id;
        return jsonb_build_object('id', p_id);
      end if;
    end if;
    select * into p
    from public.bank_programs
    where id = coalesce((p_input->>'programId')::uuid, s.program_id)
    for update;
    if not found then raise exception 'NOT_FOUND'; end if;
    if not public.bank_program_can_read(uid, p.id) then raise exception 'FORBIDDEN'; end if;

    if p_id is null then
      v_owner_id := case when is_admin and p.scope <> 'private' then p.owner_id else uid end;
      insert into public.bank_subjects(program_id, title, owner_id, scope)
      values(p.id, btrim(p_input->>'title'), v_owner_id, 'private')
      returning id::text into newid;
    else
      if s.program_id <> p.id then
        select * into parent from public.bank_subject_policy(s.id);
        if parent.grade <> p.grade then raise exception 'INVALID_INPUT'; end if;
        if not is_admin and s.owner_id is distinct from uid then raise exception 'FORBIDDEN'; end if;
      end if;
      update public.bank_subjects
      set program_id = p.id,
          title = coalesce(btrim(p_input->>'title'), title),
          version = version + 1
      where id = s.id;
      newid := p_id;
    end if;

  else
    if p_id is not null then
      select * into t from public.topics where id = p_id for update;
      if not found then raise exception 'NOT_FOUND'; end if;
      if not public.bank_test_can_edit(uid, t.id) then raise exception 'FORBIDDEN'; end if;
      if p_version is null or t.content_version <> p_version then raise exception 'CONFLICT'; end if;
      if p_delete then
        perform public.teacher_topic_delete(p_token, t.id, p_version);
        return jsonb_build_object('id', p_id);
      end if;
    end if;
    select * into s
    from public.bank_subjects
    where id = coalesce((p_input->>'subjectId')::uuid, t.bank_subject_id)
    for update;
    if not found then raise exception 'NOT_FOUND'; end if;
    if not public.bank_subject_can_read(uid, s.id) then raise exception 'FORBIDDEN'; end if;
    select * into parent from public.bank_subject_policy(s.id);

    if p_id is not null and parent.grade <> t.khoi then
      raise exception 'INVALID_INPUT';
    end if;

    v_owner_id := case
      when p_id is not null then t.owner_id
      when is_admin and parent.effective_scope <> 'private' then parent.owner_id
      else uid
    end;
    v_kind := case
      when p_id is not null then t.kind
      when is_admin and parent.effective_scope <> 'private' then 'shared'
      else 'teacher'
    end;

    caption := coalesce(btrim(p_input->>'title'), t.test);
    if exists(
      select 1 from public.topics
      where bank_subject_id = s.id
        and owner_id is not distinct from v_owner_id
        and lower(btrim(test)) = lower(caption)
        and id is distinct from p_id
    ) then
      raise exception 'BANK_NAME_EXISTS';
    end if;
    if p_input ? 'formId' and p_input->>'formId' is not null and p_input->>'formId' !~ '^[A-Za-z0-9_-]{10,200}$' then
      raise exception 'INVALID_INPUT';
    end if;
    if p_id is null then
      loop
        newid := 'gv' || nextval('public.topic_seq');
        exit when not exists(select 1 from public.topics where id = newid);
      end loop;
      insert into public.topics(id, khoi, chude, test, kind, owner_id, bank_subject_id, bank_scope, legacy_form_id, external_id)
      values(newid, parent.grade, s.title, caption, v_kind, v_owner_id, s.id, 'private', p_input->>'formId', p_input->>'externalId');
    else
      update public.topics
      set test = caption,
          bank_subject_id = s.id,
          legacy_form_id = case when p_input ? 'formId' then p_input->>'formId' else legacy_form_id end,
          ready = case when p_input ? 'formId' and legacy_form_id is distinct from p_input->>'formId' then false else ready end,
          content_version = content_version + 1
      where id = t.id;
      newid := p_id;
    end if;
  end if;

  return public.bank_entity_get(p_token, p_kind, newid);
exception
  when unique_violation then raise exception 'BANK_NAME_EXISTS';
  when invalid_text_representation or check_violation then raise exception 'INVALID_INPUT';
end $$;

-- 6. Update bank_share so sharing a parent never overwrites another teacher's private children.
create or replace function public.bank_share(p_actor uuid, p_kind text, p_id text, p_scope text, p_school uuid)
returns void language plpgsql security definer set search_path='' as $$
declare
  p public.bank_programs;
  s public.bank_subjects;
  t public.topics;
  parent record;
begin
  if not exists(select 1 from public.users where id = p_actor and role = 'admin') then
    raise exception 'FORBIDDEN';
  end if;
  if p_scope is null or p_scope not in ('private', 'school', 'system')
    or (p_scope = 'school' and (p_school is null or not exists(select 1 from public.schools where id = p_school)))
    or (p_scope <> 'school' and p_school is not null) then
    raise exception 'INVALID_INPUT';
  end if;
  if p_kind = 'programs' then
    select * into p from public.bank_programs where id = p_id::uuid for update;
    if not found then raise exception 'NOT_FOUND'; end if;
    update public.bank_subjects
    set scope = 'private', scope_school_id = null, version = version + 1
    where program_id = p.id and owner_id is not distinct from p.owner_id;
    update public.topics
    set bank_scope = 'private', bank_scope_school_id = null, content_version = content_version + 1
    where bank_subject_id in (select id from public.bank_subjects where program_id = p.id and owner_id is not distinct from p.owner_id)
      and owner_id is not distinct from p.owner_id;
    update public.bank_programs
    set scope = p_scope,
        scope_school_id = p_school,
        owner_id = case when p_scope = 'private' and owner_id is null then p_actor else owner_id end,
        version = version + 1
    where id = p.id;
  elsif p_kind = 'subjects' then
    select * into s from public.bank_subjects where id = p_id::uuid for update;
    if not found then raise exception 'NOT_FOUND'; end if;
    select * into p from public.bank_programs where id = s.program_id for update;
    if s.owner_id is not distinct from p.owner_id and p.scope <> 'private' then
      raise exception 'BANK_SCOPE_INHERITED';
    end if;
    update public.topics
    set bank_scope = 'private', bank_scope_school_id = null, content_version = content_version + 1
    where bank_subject_id = s.id and owner_id is not distinct from s.owner_id;
    update public.bank_subjects
    set scope = p_scope,
        scope_school_id = p_school,
        owner_id = case when p_scope = 'private' and owner_id is null then p_actor else owner_id end,
        version = version + 1
    where id = s.id;
  elsif p_kind = 'tests' then
    select * into t from public.topics where id = p_id for update;
    if not found then raise exception 'NOT_FOUND'; end if;
    select * into parent from public.bank_subject_policy(t.bank_subject_id);
    if t.owner_id is not distinct from parent.owner_id and parent.effective_scope <> 'private' then
      raise exception 'BANK_SCOPE_INHERITED';
    end if;
    update public.topics
    set bank_scope = p_scope,
        bank_scope_school_id = p_school,
        owner_id = case when p_scope = 'private' and owner_id is null then p_actor else owner_id end,
        content_version = content_version + 1
    where id = t.id;
  else
    raise exception 'INVALID_INPUT';
  end if;
end $$;

-- 7. Update teacher_question_bank_copy to allow copying into any readable subject of the same grade.
create or replace function public.teacher_question_bank_copy(
  p_token_hash text,
  p_request_id uuid,
  p_fingerprint text,
  p_source_id text,
  p_source_version bigint,
  p_target_subject_id uuid,
  p_title text
)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  a jsonb;
  uid uuid;
  s public.topics;
  target record;
  r public.teacher_content_receipts;
  new_id text;
  caption text;
  result jsonb;
  n integer;
  v bigint;
begin
  a := public.teacher_content_actor(p_token_hash);
  uid := (a->>'id')::uuid;
  if p_request_id is null or p_fingerprint is null or p_fingerprint !~ '^[a-f0-9]{64}$' then
    raise exception 'INVALID_INPUT';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('bank:mutation', 0));
  select * into r from public.teacher_content_receipts where teacher_id = uid and request_id = p_request_id;
  if found then
    if r.fingerprint <> p_fingerprint then raise exception 'CONFLICT'; end if;
    return r.result;
  end if;
  select * into s from public.topics where id = p_source_id for share;
  if not found then raise exception 'NOT_FOUND'; end if;
  if not public.bank_test_can_read(uid, s.id) then raise exception 'FORBIDDEN'; end if;
  if p_source_version is null or s.content_version <> p_source_version then raise exception 'CONFLICT'; end if;
  select * into target from public.bank_subject_policy(p_target_subject_id);
  if not found then raise exception 'NOT_FOUND'; end if;
  if not public.bank_subject_can_read(uid, p_target_subject_id) or target.grade <> s.khoi then
    raise exception 'FORBIDDEN';
  end if;
  caption := coalesce(nullif(btrim(p_title), ''), s.test);
  if char_length(caption) not between 1 and 160 then raise exception 'INVALID_INPUT'; end if;
  if exists(
    select 1 from public.topics
    where bank_subject_id = p_target_subject_id
      and owner_id is not distinct from uid
      and lower(btrim(test)) = lower(caption)
  ) then
    raise exception 'BANK_NAME_EXISTS';
  end if;
  loop
    new_id := 'gv' || nextval('public.topic_seq');
    exit when not exists(select 1 from public.topics where id = new_id);
  end loop;
  insert into public.topics(id, khoi, chude, test, kind, owner_id, bank_subject_id, bank_scope, copied_from_topic_id, legacy_form_id, raw_total, ready)
  values(
    new_id,
    s.khoi,
    (select title from public.bank_subjects where id = p_target_subject_id),
    caption,
    'teacher',
    uid,
    p_target_subject_id,
    'private',
    s.id,
    s.legacy_form_id,
    0,
    false
  );
  insert into public.questions(topic_id, position, legacy_id, qtype, body, options, rows, answer, points, image, required)
  select new_id, position, legacy_id, qtype, body, options, rows, answer, points, image, required
  from public.questions
  where topic_id = s.id
  order by position;
  select count(*) into n from public.questions where topic_id = new_id;
  update public.topics
  set raw_total = coalesce((select sum(points) from public.questions where topic_id = new_id), 0),
      ready = s.ready
  where id = new_id;
  if not public.assignment_topic_ready(new_id) then
    update public.topics set ready = false where id = new_id;
  end if;
  select content_version into v from public.topics where id = new_id;
  result := jsonb_build_object('id', new_id, 'version', v, 'questions', n);
  insert into public.teacher_content_receipts(teacher_id, request_id, fingerprint, result)
  values(uid, p_request_id, p_fingerprint, result);
  return result;
end $$;

-- 8. Update teacher_question_bank_get canShare checks for private children inside shared parents.
create or replace function public.teacher_question_bank_get(p_token_hash text)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
  a jsonb;
  uid uuid;
  is_admin boolean;
  result jsonb;
begin
  a := public.teacher_content_actor(p_token_hash);
  uid := (a->>'id')::uuid;
  is_admin := (a->>'role' = 'admin');
  result := jsonb_build_object(
    'programs', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', p.id,
        'title', p.title,
        'grade', p.grade,
        'ownerId', p.owner_id,
        'scope', p.scope,
        'scopeSchoolId', p.scope_school_id,
        'effectiveScope', p.scope,
        'effectiveSchoolId', p.scope_school_id,
        'version', p.version,
        'canEdit', public.bank_program_can_edit(uid, p.id),
        'canShare', is_admin
      ) order by p.grade, p.title, p.id)
      from public.bank_programs p
      where public.bank_program_can_read(uid, p.id)
    ), '[]'::jsonb),
    'subjects', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', s.id,
        'title', s.title,
        'programId', s.program_id,
        'grade', p.grade,
        'ownerId', p.owner_id,
        'scope', s.scope,
        'scopeSchoolId', s.scope_school_id,
        'effectiveScope', p.effective_scope,
        'effectiveSchoolId', p.effective_school_id,
        'version', s.version,
        'canEdit', public.bank_subject_can_edit(uid, s.id),
        'canShare', is_admin and (s.owner_id is distinct from bp.owner_id or bp.scope = 'private')
      ) order by p.grade, s.title, s.id)
      from public.bank_subjects s
      join public.bank_programs bp on bp.id = s.program_id
      cross join lateral public.bank_subject_policy(s.id) p
      where public.bank_subject_can_read(uid, s.id)
    ), '[]'::jsonb),
    'tests', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', t.id,
        'externalId', t.external_id,
        'grade', t.khoi,
        'subject', t.chude,
        'title', t.test,
        'kind', t.kind,
        'formId', t.legacy_form_id,
        'ready', t.ready,
        'questions', (select count(*) from public.questions q where q.topic_id = t.id),
        'programId', p.program_id,
        'subjectId', t.bank_subject_id,
        'programTitle', bp.title,
        'ownerId', t.owner_id,
        'scope', t.bank_scope,
        'scopeSchoolId', t.bank_scope_school_id,
        'effectiveScope', p.effective_scope,
        'effectiveSchoolId', p.effective_school_id,
        'version', t.content_version,
        'canEdit', public.bank_test_can_edit(uid, t.id),
        'canShare', is_admin and (t.owner_id is distinct from sp.owner_id or sp.effective_scope = 'private')
      ) order by t.khoi, t.chude, t.test, t.id)
      from public.topics t
      cross join lateral public.bank_test_policy(t.id) p
      cross join lateral public.bank_subject_policy(t.bank_subject_id) sp
      join public.bank_programs bp on bp.id = p.program_id
      where public.bank_test_can_read(uid, t.id)
    ), '[]'::jsonb)
  );
  if is_admin then
    result := result || jsonb_build_object(
      'schools', coalesce((
        select jsonb_agg(jsonb_build_object('id', id, 'name', name) order by name, id)
        from public.schools
      ), '[]'::jsonb)
    );
  end if;
  return result;
end $$;

-- 9. Guard deleting teachers who own bank_subjects.
do $$
declare
  src text;
begin
  src := pg_get_functiondef('public.teacher_user_delete(text,uuid)'::regprocedure);
  if position('from public.bank_subjects' in src) = 0 then
    src := replace(
      src,
      'or exists(select 1 from public.bank_programs where owner_id = p_user_id)',
      'or exists(select 1 from public.bank_programs where owner_id = p_user_id) or exists(select 1 from public.bank_subjects where owner_id = p_user_id)'
    );
    execute src;
  end if;
end $$;

-- 10. Lock down execute privileges.
do $$
declare
  f record;
begin
  for f in
    select p.oid::regprocedure signature
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname in (
        'bank_subject_policy',
        'bank_test_policy',
        'bank_legacy_subject',
        'bank_attach_topic',
        'bank_write',
        'bank_share',
        'teacher_question_bank_copy',
        'teacher_question_bank_get',
        'teacher_user_delete'
      )
  loop
    execute format('revoke all on function %s from public, anon, authenticated', f.signature);
    execute format('grant execute on function %s to service_role', f.signature);
  end loop;
end $$;

commit;
