-- Multi-school branches/campuses, teacher-school many-to-many assignments,
-- admin user management, multi-school class creation, per-school period times
-- and settings, and richer public_classes metadata for student login.
begin;

-- 1. Branches/campuses on public.schools (parent -> child, max depth 2).
alter table public.schools
  add column if not exists parent_id uuid references public.schools(id) on delete restrict;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.schools'::regclass
      and conname = 'schools_parent_not_self'
  ) then
    alter table public.schools
      add constraint schools_parent_not_self
      check (parent_id is null or parent_id <> id);
  end if;
end $$;

create index if not exists schools_parent_idx on public.schools(parent_id);

-- 2. Active flag on public.users and many-to-many public.user_schools.
alter table public.users
  add column if not exists active boolean not null default true;

create table if not exists public.user_schools (
  user_id uuid not null references public.users(id) on delete cascade,
  school_id uuid not null references public.schools(id) on delete restrict,
  primary key (user_id, school_id)
);

create index if not exists user_schools_school_idx on public.user_schools(school_id);

alter table public.user_schools enable row level security;
revoke all on table public.user_schools from public, anon, authenticated;
grant all on table public.user_schools to service_role;

insert into public.user_schools(user_id, school_id)
select id, school_id from public.users
on conflict do nothing;

insert into public.user_schools(user_id, school_id)
select distinct teacher_id, school_id from public.classes
on conflict do nothing;

-- Relax composite FK classes(school_id, teacher_id) -> users(school_id, id)
-- so a teacher can own classes across multiple assigned schools/branches.
do $$
declare
  fk record;
begin
  for fk in
    select conname
    from pg_constraint
    where conrelid = 'public.classes'::regclass
      and confrelid = 'public.users'::regclass
      and contype = 'f'
  loop
    execute format('alter table public.classes drop constraint %I', fk.conname);
  end loop;

  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.classes'::regclass
      and conname = 'classes_teacher_id_fkey'
  ) then
    alter table public.classes
      add constraint classes_teacher_id_fkey
      foreign key (teacher_id) references public.users(id);
  end if;
end $$;

-- 3. Core auth & access helpers.
create or replace function public.auth_teacher_lookup(p_username text)
returns jsonb language sql stable security definer set search_path='' as $$
  select jsonb_build_object(
    'id', id,
    'passwordHash', password_hash,
    'displayName', display_name,
    'mustChangePassword', must_change_password
  )
  from public.users
  where username = p_username and active = true
$$;

create or replace function public.auth_session(p_token_hash text)
returns jsonb language sql stable security definer set search_path='' as $$
  select case
    when s.kind = 'teacher' then jsonb_build_object(
      'kind', 'teacher',
      'id', u.id,
      'schoolId', u.school_id,
      'displayName', u.display_name,
      'role', u.role,
      'mustChangePassword', u.must_change_password
    )
    else jsonb_build_object(
      'kind', 'student',
      'id', st.id,
      'schoolId', c.school_id,
      'displayName', st.full_name,
      'classId', c.id
    )
  end
  from public.app_sessions s
  left join public.users u on u.id = s.user_id
  left join public.students st on st.id = s.student_id
  left join public.classes c on c.id = st.class_id
  where s.token_hash = p_token_hash
    and s.revoked_at is null
    and s.expires_at > now()
    and ((s.kind = 'teacher' and u.id is not null and u.active = true)
      or (s.kind = 'student' and st.id is not null))
$$;

create or replace function public.user_can_access_school(p_user_id uuid, p_school_id uuid)
returns boolean language sql stable security definer set search_path='' as $$
  select exists(
    select 1
    from public.users u
    where u.id = p_user_id
      and u.active = true
      and (
        u.role = 'admin'
        or exists(
          select 1 from public.user_schools us
          where us.user_id = u.id and us.school_id = p_school_id
        )
      )
  )
$$;

create or replace function public.teacher_can_manage_class(p_token_hash text, p_class_id uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
  a jsonb;
begin
  a := public.auth_session(p_token_hash);
  if a is null then raise exception 'UNAUTHENTICATED'; end if;
  if a->>'kind' <> 'teacher' or (a->>'mustChangePassword')::boolean then
    raise exception 'FORBIDDEN';
  end if;
  if not exists(
    select 1 from public.classes
    where id = p_class_id
      and (teacher_id = (a->>'id')::uuid or a->>'role' = 'admin')
  ) then
    raise exception 'FORBIDDEN';
  end if;
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.bank_actor_can_read(
  p_actor uuid,
  p_owner uuid,
  p_scope text,
  p_school uuid
)
returns boolean language sql stable security definer set search_path='' as $$
  select exists(
    select 1 from public.users u
    where u.id = p_actor
      and (
        u.role = 'admin'
        or u.id = p_owner
        or p_scope = 'system'
        or (
          p_scope = 'school' and (
            p_school = u.school_id
            or exists(
              select 1 from public.user_schools us
              where us.user_id = u.id and us.school_id = p_school
            )
            or exists(
              select 1
              from public.user_schools us
              join public.schools bs on bs.id = us.school_id
              where us.user_id = u.id and bs.parent_id = p_school
            )
          )
        )
      )
  )
$$;

-- 4. Schools & branches RPCs.
create or replace function public.teacher_schools_list(p_token_hash text)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
  a jsonb;
  uid uuid;
  sid uuid;
  is_admin boolean;
begin
  a := public.auth_session(p_token_hash);
  if a is null then raise exception 'UNAUTHENTICATED'; end if;
  if a->>'kind' <> 'teacher' or (a->>'mustChangePassword')::boolean then
    raise exception 'FORBIDDEN';
  end if;
  uid := (a->>'id')::uuid;
  select school_id, (role = 'admin') into sid, is_admin
  from public.users where id = uid;

  return jsonb_build_object(
    'canManage', coalesce(is_admin, false),
    'currentSchoolId', sid,
    'schools', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', s.id,
        'parentId', s.parent_id,
        'parentName', ps.name,
        'name', s.name,
        'code', s.code,
        'address', s.address,
        'phone', s.phone,
        'note', s.note,
        'aiEnabled', s.ai_enabled,
        'examEnabled', s.exam_enabled,
        'assigned', (
          coalesce(is_admin, false)
          or exists(
            select 1 from public.user_schools us
            where us.user_id = uid and us.school_id = s.id
          )
        ),
        'teachers', (
          select count(distinct x.user_id) from (
            select us.user_id from public.user_schools us where us.school_id = s.id
            union
            select u.id from public.users u where u.school_id = s.id
          ) x
        ),
        'classes', (select count(*) from public.classes c where c.school_id = s.id),
        'students', (
          select count(*) from public.students st
          join public.classes c on c.id = st.class_id
          where c.school_id = s.id
        ),
        'branchCount', (select count(*) from public.schools b where b.parent_id = s.id),
        'createdAt', s.created_at
      ) order by lower(coalesce(ps.name, s.name)), (s.parent_id is not null), lower(s.name), s.id)
      from public.schools s
      left join public.schools ps on ps.id = s.parent_id
      where coalesce(is_admin, false)
        or exists(
          select 1 from public.user_schools us
          where us.user_id = uid and us.school_id = s.id
        )
        or exists(
          select 1
          from public.user_schools us
          join public.schools bs on bs.id = us.school_id
          where us.user_id = uid and bs.parent_id = s.id
        )
    ), '[]'::jsonb)
  );
end $$;

create or replace function public.teacher_school_create(p_token_hash text, p_input jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  a jsonb;
  uid uuid;
  u_role text;
  v_name text;
  v_code text;
  v_address text;
  v_phone text;
  v_note text;
  v_parent_id uuid;
  v_parent public.schools;
  new_id uuid;
begin
  a := public.auth_session(p_token_hash);
  if a is null then raise exception 'UNAUTHENTICATED'; end if;
  if a->>'kind' <> 'teacher' or (a->>'mustChangePassword')::boolean then
    raise exception 'FORBIDDEN';
  end if;
  uid := (a->>'id')::uuid;
  select role into u_role from public.users where id = uid;
  if u_role <> 'admin' then raise exception 'FORBIDDEN'; end if;
  if jsonb_typeof(p_input) is distinct from 'object' then raise exception 'INVALID_INPUT'; end if;

  v_name := btrim(coalesce(p_input->>'name', ''));
  v_code := nullif(btrim(coalesce(p_input->>'code', '')), '');
  v_address := btrim(coalesce(p_input->>'address', ''));
  v_phone := btrim(coalesce(p_input->>'phone', ''));
  v_note := btrim(coalesce(p_input->>'note', ''));
  v_parent_id := nullif(btrim(coalesce(p_input->>'parentId', '')), '')::uuid;

  if char_length(v_name) not between 1 and 160
    or char_length(coalesce(v_code, '')) > 40
    or char_length(v_address) > 300
    or char_length(v_phone) > 30
    or char_length(v_note) > 1000 then
    raise exception 'INVALID_INPUT';
  end if;

  if v_parent_id is not null then
    select * into v_parent from public.schools where id = v_parent_id;
    if not found then raise exception 'NOT_FOUND'; end if;
    if v_parent.parent_id is not null then raise exception 'SCHOOL_MAX_DEPTH'; end if;
  end if;

  if exists(
    select 1 from public.schools
    where lower(btrim(name)) = lower(v_name)
      and coalesce(parent_id, '00000000-0000-0000-0000-000000000000'::uuid)
        = coalesce(v_parent_id, '00000000-0000-0000-0000-000000000000'::uuid)
  ) then
    raise exception 'SCHOOL_NAME_EXISTS';
  end if;

  if v_code is not null and exists(
    select 1 from public.schools
    where code is not null and lower(btrim(code)) = lower(v_code)
  ) then
    raise exception 'SCHOOL_NAME_EXISTS';
  end if;

  insert into public.schools(parent_id, name, code, address, phone, note)
  values (v_parent_id, v_name, v_code, v_address, v_phone, v_note)
  returning id into new_id;

  return jsonb_build_object('id', new_id);
exception when invalid_text_representation then
  raise exception 'INVALID_INPUT';
end $$;

create or replace function public.teacher_school_update(
  p_token_hash text,
  p_school_id uuid,
  p_input jsonb
)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  a jsonb;
  uid uuid;
  u_role text;
  v_name text;
  v_code text;
  v_address text;
  v_phone text;
  v_note text;
  v_parent_id uuid;
  v_parent public.schools;
  s public.schools;
begin
  a := public.auth_session(p_token_hash);
  if a is null then raise exception 'UNAUTHENTICATED'; end if;
  if a->>'kind' <> 'teacher' or (a->>'mustChangePassword')::boolean then
    raise exception 'FORBIDDEN';
  end if;
  uid := (a->>'id')::uuid;
  select role into u_role from public.users where id = uid;
  if u_role <> 'admin' then raise exception 'FORBIDDEN'; end if;
  if jsonb_typeof(p_input) is distinct from 'object' then raise exception 'INVALID_INPUT'; end if;

  select * into s from public.schools where id = p_school_id for update;
  if not found then raise exception 'NOT_FOUND'; end if;

  v_name := btrim(coalesce(case when p_input ? 'name' then p_input->>'name' else s.name end, ''));
  v_code := case when p_input ? 'code' then nullif(btrim(coalesce(p_input->>'code', '')), '') else s.code end;
  v_address := btrim(coalesce(case when p_input ? 'address' then p_input->>'address' else s.address end, ''));
  v_phone := btrim(coalesce(case when p_input ? 'phone' then p_input->>'phone' else s.phone end, ''));
  v_note := btrim(coalesce(case when p_input ? 'note' then p_input->>'note' else s.note end, ''));
  v_parent_id := case
    when p_input ? 'parentId' then nullif(btrim(coalesce(p_input->>'parentId', '')), '')::uuid
    else s.parent_id
  end;

  if char_length(v_name) not between 1 and 160
    or char_length(coalesce(v_code, '')) > 40
    or char_length(v_address) > 300
    or char_length(v_phone) > 30
    or char_length(v_note) > 1000 then
    raise exception 'INVALID_INPUT';
  end if;

  if v_parent_id = p_school_id then raise exception 'INVALID_INPUT'; end if;
  if v_parent_id is not null then
    select * into v_parent from public.schools where id = v_parent_id;
    if not found then raise exception 'NOT_FOUND'; end if;
    if v_parent.parent_id is not null then raise exception 'SCHOOL_MAX_DEPTH'; end if;
    if exists(select 1 from public.schools where parent_id = p_school_id) then
      raise exception 'SCHOOL_HAS_BRANCHES';
    end if;
  end if;

  if exists(
    select 1 from public.schools
    where id <> p_school_id
      and lower(btrim(name)) = lower(v_name)
      and coalesce(parent_id, '00000000-0000-0000-0000-000000000000'::uuid)
        = coalesce(v_parent_id, '00000000-0000-0000-0000-000000000000'::uuid)
  ) then
    raise exception 'SCHOOL_NAME_EXISTS';
  end if;

  if v_code is not null and exists(
    select 1 from public.schools
    where id <> p_school_id and code is not null and lower(btrim(code)) = lower(v_code)
  ) then
    raise exception 'SCHOOL_NAME_EXISTS';
  end if;

  update public.schools
  set parent_id = v_parent_id,
      name = v_name,
      code = v_code,
      address = v_address,
      phone = v_phone,
      note = v_note
  where id = p_school_id;

  return jsonb_build_object('id', p_school_id);
exception when invalid_text_representation then
  raise exception 'INVALID_INPUT';
end $$;

create or replace function public.teacher_school_delete(p_token_hash text, p_school_id uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  a jsonb;
  uid uuid;
  u_role text;
  my_school uuid;
begin
  a := public.auth_session(p_token_hash);
  if a is null then raise exception 'UNAUTHENTICATED'; end if;
  if a->>'kind' <> 'teacher' or (a->>'mustChangePassword')::boolean then
    raise exception 'FORBIDDEN';
  end if;
  uid := (a->>'id')::uuid;
  select role, school_id into u_role, my_school from public.users where id = uid;
  if u_role <> 'admin' then raise exception 'FORBIDDEN'; end if;

  perform 1 from public.schools where id = p_school_id for update;
  if not found then raise exception 'NOT_FOUND'; end if;

  if p_school_id = my_school
    or exists(select 1 from public.schools where parent_id = p_school_id)
    or exists(select 1 from public.users where school_id = p_school_id)
    or exists(select 1 from public.user_schools where school_id = p_school_id)
    or exists(select 1 from public.classes where school_id = p_school_id)
    or exists(select 1 from public.bank_programs where scope_school_id = p_school_id)
    or exists(select 1 from public.bank_subjects where scope_school_id = p_school_id)
    or exists(select 1 from public.topics where bank_scope_school_id = p_school_id)
  then
    raise exception 'SCHOOL_IN_USE';
  end if;

  delete from public.schools where id = p_school_id;
  return jsonb_build_object('deleted', true);
end $$;

-- 5. Teacher / Admin user management RPCs (Admin only).
create or replace function public.teacher_users_list(p_token_hash text)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
  a jsonb;
  uid uuid;
  u_role text;
begin
  a := public.auth_session(p_token_hash);
  if a is null then raise exception 'UNAUTHENTICATED'; end if;
  if a->>'kind' <> 'teacher' or (a->>'mustChangePassword')::boolean then
    raise exception 'FORBIDDEN';
  end if;
  uid := (a->>'id')::uuid;
  select role into u_role from public.users where id = uid;
  if u_role <> 'admin' then raise exception 'FORBIDDEN'; end if;

  return jsonb_build_object(
    'currentUserId', uid,
    'users', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', u.id,
        'username', u.username,
        'displayName', u.display_name,
        'role', u.role,
        'active', u.active,
        'mustChangePassword', u.must_change_password,
        'schoolId', u.school_id,
        'schoolIds', coalesce((
          select jsonb_agg(x.school_id order by x.school_id)
          from (
            select us.school_id from public.user_schools us where us.user_id = u.id
            union
            select u.school_id
          ) x
        ), '[]'::jsonb),
        'classes', (select count(*) from public.classes c where c.teacher_id = u.id),
        'hasHistory', (
          exists(select 1 from public.classes c where c.teacher_id = u.id)
          or exists(select 1 from public.topics t where t.owner_id = u.id)
          or exists(select 1 from public.bank_programs bp where bp.owner_id = u.id)
        )
      ) order by (u.role <> 'admin'), lower(u.display_name), lower(u.username))
      from public.users u
    ), '[]'::jsonb)
  );
end $$;

create or replace function public.teacher_user_create(p_token_hash text, p_input jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  a jsonb;
  uid uuid;
  u_role text;
  v_username text;
  v_display_name text;
  v_role text;
  v_password_hash text;
  v_school_ids uuid[];
  v_primary_school uuid;
  new_id uuid;
  sid uuid;
begin
  a := public.auth_session(p_token_hash);
  if a is null then raise exception 'UNAUTHENTICATED'; end if;
  if a->>'kind' <> 'teacher' or (a->>'mustChangePassword')::boolean then
    raise exception 'FORBIDDEN';
  end if;
  uid := (a->>'id')::uuid;
  select role into u_role from public.users where id = uid;
  if u_role <> 'admin' then raise exception 'FORBIDDEN'; end if;
  if jsonb_typeof(p_input) is distinct from 'object' then raise exception 'INVALID_INPUT'; end if;

  v_username := btrim(coalesce(p_input->>'username', ''));
  v_display_name := btrim(coalesce(p_input->>'displayName', ''));
  v_role := coalesce(p_input->>'role', 'teacher');
  v_password_hash := p_input->>'passwordHash';

  if v_username !~ '^[a-zA-Z0-9._-]{3,80}$'
    or char_length(v_display_name) not between 1 and 120
    or v_role not in ('admin', 'teacher')
    or v_password_hash is null
    or v_password_hash !~ '^ic3-pbkdf2\$1\$600000\$[a-f0-9]{32}\$[a-f0-9]{64}$'
    or jsonb_typeof(p_input->'schoolIds') is distinct from 'array'
    or jsonb_array_length(p_input->'schoolIds') < 1
  then
    raise exception 'INVALID_INPUT';
  end if;

  select coalesce(array_agg(distinct (x)::uuid), '{}'::uuid[])
  into v_school_ids
  from jsonb_array_elements_text(p_input->'schoolIds') x;

  if cardinality(v_school_ids) < 1 then raise exception 'INVALID_INPUT'; end if;
  if exists(
    select 1 from unnest(v_school_ids) x
    where not exists(select 1 from public.schools s where s.id = x)
  ) then
    raise exception 'NOT_FOUND';
  end if;

  v_primary_school := nullif(btrim(coalesce(p_input->>'schoolId', '')), '')::uuid;
  if v_primary_school is null then
    v_primary_school := v_school_ids[1];
  elsif not (v_primary_school = any(v_school_ids)) then
    raise exception 'INVALID_INPUT';
  end if;

  if exists(select 1 from public.users where lower(username) = lower(v_username)) then
    raise exception 'USER_EXISTS';
  end if;

  insert into public.users(school_id, username, password_hash, display_name, role, must_change_password, active)
  values (v_primary_school, v_username, v_password_hash, v_display_name, v_role, true, true)
  returning id into new_id;

  foreach sid in array v_school_ids loop
    insert into public.user_schools(user_id, school_id)
    values (new_id, sid)
    on conflict do nothing;
  end loop;

  return jsonb_build_object('id', new_id);
exception when invalid_text_representation then
  raise exception 'INVALID_INPUT';
when unique_violation then
  raise exception 'USER_EXISTS';
end $$;

create or replace function public.teacher_user_update(
  p_token_hash text,
  p_user_id uuid,
  p_input jsonb
)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  a jsonb;
  uid uuid;
  u_role text;
  u public.users;
  v_display_name text;
  v_role text;
  v_active boolean;
  v_school_ids uuid[];
  v_primary_school uuid;
  sid uuid;
begin
  a := public.auth_session(p_token_hash);
  if a is null then raise exception 'UNAUTHENTICATED'; end if;
  if a->>'kind' <> 'teacher' or (a->>'mustChangePassword')::boolean then
    raise exception 'FORBIDDEN';
  end if;
  uid := (a->>'id')::uuid;
  select role into u_role from public.users where id = uid;
  if u_role <> 'admin' then raise exception 'FORBIDDEN'; end if;
  if jsonb_typeof(p_input) is distinct from 'object' then raise exception 'INVALID_INPUT'; end if;

  select * into u from public.users where id = p_user_id for update;
  if not found then raise exception 'NOT_FOUND'; end if;

  v_display_name := btrim(coalesce(case when p_input ? 'displayName' then p_input->>'displayName' else u.display_name end, ''));
  v_role := case when p_input ? 'role' then p_input->>'role' else u.role end;
  v_active := case when p_input ? 'active' then (p_input->>'active')::boolean else u.active end;

  if char_length(v_display_name) not between 1 and 120
    or v_role not in ('admin', 'teacher')
    or v_active is null then
    raise exception 'INVALID_INPUT';
  end if;

  if p_user_id = uid and (v_active = false or v_role <> 'admin') then
    raise exception 'CANNOT_MODIFY_SELF';
  end if;

  if p_input ? 'schoolIds' then
    if jsonb_typeof(p_input->'schoolIds') is distinct from 'array'
      or jsonb_array_length(p_input->'schoolIds') < 1 then
      raise exception 'INVALID_INPUT';
    end if;

    select coalesce(array_agg(distinct (x)::uuid), '{}'::uuid[])
    into v_school_ids
    from jsonb_array_elements_text(p_input->'schoolIds') x;

    if cardinality(v_school_ids) < 1 then raise exception 'INVALID_INPUT'; end if;
    if exists(
      select 1 from unnest(v_school_ids) x
      where not exists(select 1 from public.schools s where s.id = x)
    ) then
      raise exception 'NOT_FOUND';
    end if;

    if exists(
      select 1 from public.classes c
      where c.teacher_id = p_user_id
        and not (c.school_id = any(v_school_ids))
    ) then
      raise exception 'TEACHER_HAS_CLASSES_IN_SCHOOL';
    end if;

    v_primary_school := case
      when p_input ? 'schoolId' then nullif(btrim(coalesce(p_input->>'schoolId', '')), '')::uuid
      when u.school_id = any(v_school_ids) then u.school_id
      else v_school_ids[1]
    end;
    if v_primary_school is null then v_primary_school := v_school_ids[1]; end if;
    if not (v_primary_school = any(v_school_ids)) then
      raise exception 'INVALID_INPUT';
    end if;

    delete from public.user_schools
    where user_id = p_user_id and not (school_id = any(v_school_ids));

    foreach sid in array v_school_ids loop
      insert into public.user_schools(user_id, school_id)
      values (p_user_id, sid)
      on conflict do nothing;
    end loop;
  else
    v_primary_school := u.school_id;
    if p_input ? 'schoolId' then
      v_primary_school := nullif(btrim(coalesce(p_input->>'schoolId', '')), '')::uuid;
      if v_primary_school is null
        or not exists(select 1 from public.schools where id = v_primary_school) then
        raise exception 'INVALID_INPUT';
      end if;
      insert into public.user_schools(user_id, school_id)
      values (p_user_id, v_primary_school)
      on conflict do nothing;
    end if;
  end if;

  update public.users
  set display_name = v_display_name,
      role = v_role,
      active = v_active,
      school_id = v_primary_school
  where id = p_user_id;

  if not v_active then
    update public.app_sessions
    set revoked_at = now()
    where user_id = p_user_id and revoked_at is null;
  end if;

  return jsonb_build_object('id', p_user_id);
exception when invalid_text_representation then
  raise exception 'INVALID_INPUT';
end $$;

create or replace function public.teacher_user_reset_password(
  p_token_hash text,
  p_user_id uuid,
  p_password_hash text
)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  a jsonb;
  uid uuid;
  u_role text;
begin
  a := public.auth_session(p_token_hash);
  if a is null then raise exception 'UNAUTHENTICATED'; end if;
  if a->>'kind' <> 'teacher' or (a->>'mustChangePassword')::boolean then
    raise exception 'FORBIDDEN';
  end if;
  uid := (a->>'id')::uuid;
  select role into u_role from public.users where id = uid;
  if u_role <> 'admin' then raise exception 'FORBIDDEN'; end if;

  if p_password_hash is null
    or p_password_hash !~ '^ic3-pbkdf2\$1\$600000\$[a-f0-9]{32}\$[a-f0-9]{64}$' then
    raise exception 'INVALID_INPUT';
  end if;

  update public.users
  set password_hash = p_password_hash,
      must_change_password = true
  where id = p_user_id;

  if not found then raise exception 'NOT_FOUND'; end if;

  update public.app_sessions
  set revoked_at = now()
  where user_id = p_user_id and revoked_at is null;

  return jsonb_build_object('id', p_user_id);
end $$;

create or replace function public.teacher_user_delete(p_token_hash text, p_user_id uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  a jsonb;
  uid uuid;
  u_role text;
begin
  a := public.auth_session(p_token_hash);
  if a is null then raise exception 'UNAUTHENTICATED'; end if;
  if a->>'kind' <> 'teacher' or (a->>'mustChangePassword')::boolean then
    raise exception 'FORBIDDEN';
  end if;
  uid := (a->>'id')::uuid;
  select role into u_role from public.users where id = uid;
  if u_role <> 'admin' then raise exception 'FORBIDDEN'; end if;
  if p_user_id = uid then raise exception 'CANNOT_MODIFY_SELF'; end if;

  perform 1 from public.users where id = p_user_id for update;
  if not found then raise exception 'NOT_FOUND'; end if;

  if exists(select 1 from public.classes where teacher_id = p_user_id)
    or exists(select 1 from public.topics where owner_id = p_user_id)
    or exists(select 1 from public.bank_programs where owner_id = p_user_id)
  then
    raise exception 'USER_IN_USE';
  end if;

  delete from public.app_sessions where user_id = p_user_id;
  delete from public.timetable_versions where owner_id = p_user_id;
  delete from public.teacher_import_receipts where teacher_id = p_user_id;
  delete from public.teacher_content_receipts where teacher_id = p_user_id;
  delete from public.user_schools where user_id = p_user_id;
  delete from public.users where id = p_user_id;

  return jsonb_build_object('deleted', true);
end $$;

-- 6. Multi-school catalog, roster write, excel import, period times, settings, public classes.
create or replace function public.teacher_catalog(p_token_hash text)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
  a jsonb;
  uid uuid;
  is_admin boolean;
begin
  a := public.teacher_content_actor(p_token_hash);
  uid := (a->>'id')::uuid;
  is_admin := (a->>'role' = 'admin');

  return jsonb_build_object(
    'classes', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', c.id,
        'name', c.name,
        'grade', c.khoi,
        'note', c.note,
        'locked', c.locked,
        'students', (select count(*) from public.students where class_id = c.id),
        'schoolId', c.school_id,
        'schoolName', s.name,
        'parentSchoolId', s.parent_id,
        'parentSchoolName', ps.name,
        'schoolLabel', case when ps.name is not null then ps.name || ' — ' || s.name else s.name end,
        'teacherId', c.teacher_id,
        'teacherName', u.display_name
      ) order by lower(coalesce(ps.name, s.name)), lower(s.name), c.name)
      from public.classes c
      join public.schools s on s.id = c.school_id
      left join public.schools ps on ps.id = s.parent_id
      join public.users u on u.id = c.teacher_id
      where is_admin or c.teacher_id = uid
    ), '[]'::jsonb),
    'students', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', st.id,
        'classId', st.class_id,
        'externalId', st.external_id,
        'fullName', st.full_name,
        'birthDate', st.birth_date,
        'note', st.note
      ) order by c.name, st.full_name)
      from public.students st
      join public.classes c on c.id = st.class_id
      where is_admin or c.teacher_id = uid
    ), '[]'::jsonb),
    'topics', public.teacher_question_bank_get(p_token_hash)->'tests'
  );
end $$;

create or replace function public.teacher_roster_write(
  p_token_hash text,
  p_request_id text,
  p_fingerprint text,
  p_action text,
  p_input jsonb
)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  a jsonb;
  ctx jsonb;
  uid uuid;
  is_admin boolean;
  school uuid;
  target_school uuid;
  target_teacher uuid;
  cls public.classes;
  st public.students;
  new_student public.students;
  item jsonb;
  cid uuid;
  sid uuid;
  result jsonb := '{}';
  pins jsonb := '[]';
  added jsonb := '[]';
  today date := (now() at time zone 'Asia/Ho_Chi_Minh')::date;
  affected uuid[] := '{}';
  enrolled_day date;
  bd date;
  raw_bd text;
  rev_school uuid;
begin
  a := public.auth_session(p_token_hash);
  if a is null then raise exception 'UNAUTHENTICATED'; end if;
  if a->>'kind' <> 'teacher' or (a->>'mustChangePassword')::boolean then
    raise exception 'FORBIDDEN';
  end if;
  uid := (a->>'id')::uuid;
  is_admin := (a->>'role' = 'admin');
  school := (a->>'schoolId')::uuid;
  if p_request_id is null
    or p_request_id !~ '^[a-f0-9-]{36}$'
    or p_fingerprint is null
    or p_fingerprint !~ '^[a-f0-9]{64}$'
    or jsonb_typeof(p_input) is distinct from 'object' then
    raise exception 'INVALID_INPUT';
  end if;

  if p_action = 'class.create' then
    target_school := coalesce(nullif(btrim(coalesce(p_input->>'schoolId', '')), '')::uuid, school);
    if not exists(select 1 from public.schools where id = target_school) then
      raise exception 'NOT_FOUND';
    end if;
    if not public.user_can_access_school(uid, target_school) then
      raise exception 'FORBIDDEN';
    end if;
  elsif p_action = 'class.update' and p_input ? 'schoolId' then
    target_school := coalesce(nullif(btrim(coalesce(p_input->>'schoolId', '')), '')::uuid, school);
    if not exists(select 1 from public.schools where id = target_school) then
      raise exception 'NOT_FOUND';
    end if;
    if not public.user_can_access_school(uid, target_school) then
      raise exception 'FORBIDDEN';
    end if;
  else
    target_school := school;
  end if;

  perform pg_advisory_xact_lock(hashtextextended('excel-school:' || target_school::text, 0));
  ctx := public.teacher_roster_context(p_token_hash, p_request_id, p_fingerprint, null, null);
  if ctx->'receipt' <> 'null'::jsonb then return ctx->'receipt'; end if;

  cid := (p_input->>'classId')::uuid;
  sid := (p_input->>'studentId')::uuid;
  if cid is not null then
    perform public.teacher_can_manage_class(p_token_hash, cid);
    select * into cls from public.classes where id = cid for update;
  end if;
  if sid is not null then
    select * into st from public.students where id = sid for update;
    if not found then raise exception 'FORBIDDEN'; end if;
    perform public.teacher_can_manage_class(p_token_hash, st.class_id);
    affected := array_append(affected, st.class_id);
  end if;

  if p_action = 'class.create' then
    target_teacher := uid;
    if p_input ? 'teacherId' and nullif(btrim(coalesce(p_input->>'teacherId', '')), '') is not null then
      target_teacher := (p_input->>'teacherId')::uuid;
      if not is_admin and target_teacher <> uid then
        raise exception 'FORBIDDEN';
      end if;
      if not exists(select 1 from public.users where id = target_teacher) then
        raise exception 'NOT_FOUND';
      end if;
      insert into public.user_schools(user_id, school_id)
      values (target_teacher, target_school)
      on conflict do nothing;
    end if;
    if exists(select 1 from public.classes where school_id = target_school and name = p_input->>'name') then
      raise exception 'CLASS_EXISTS';
    end if;
    insert into public.classes(school_id, teacher_id, khoi, name, note, locked)
    values (
      target_school,
      target_teacher,
      (p_input->>'khoi')::smallint,
      p_input->>'name',
      coalesce(p_input->>'note', ''),
      coalesce((p_input->>'locked')::boolean, true)
    ) returning * into cls;
    result := jsonb_build_object('id', cls.id);
    affected := array_append(affected, cls.id);

  elsif p_action = 'class.update' then
    if cls.id is null then raise exception 'FORBIDDEN'; end if;
    target_school := case
      when p_input ? 'schoolId' and nullif(btrim(coalesce(p_input->>'schoolId', '')), '') is not null
        then (p_input->>'schoolId')::uuid
      else cls.school_id
    end;
    target_teacher := cls.teacher_id;
    if p_input ? 'teacherId' and nullif(btrim(coalesce(p_input->>'teacherId', '')), '') is not null then
      target_teacher := (p_input->>'teacherId')::uuid;
      if not is_admin and target_teacher <> cls.teacher_id then
        raise exception 'FORBIDDEN';
      end if;
      if not exists(select 1 from public.users where id = target_teacher) then
        raise exception 'NOT_FOUND';
      end if;
      insert into public.user_schools(user_id, school_id)
      values (target_teacher, target_school)
      on conflict do nothing;
    end if;
    if exists(
      select 1 from public.classes
      where school_id = target_school
        and name = coalesce(p_input->>'name', cls.name)
        and id <> cid
    ) then
      raise exception 'CLASS_EXISTS';
    end if;
    if left(coalesce(p_input->>'name', cls.name), 1) <> coalesce(p_input->>'khoi', cls.khoi::text) then
      raise exception 'INVALID_INPUT';
    end if;
    update public.classes
    set school_id = target_school,
        teacher_id = target_teacher,
        name = coalesce(p_input->>'name', name),
        khoi = coalesce((p_input->>'khoi')::smallint, khoi),
        note = coalesce(p_input->>'note', note),
        locked = coalesce((p_input->>'locked')::boolean, locked)
    where id = cid;
    if coalesce((p_input->>'locked')::boolean, false) then
      update public.app_sessions
      set revoked_at = now()
      where student_id in (select id from public.students where class_id = cid)
        and revoked_at is null;
    end if;
    affected := array_append(affected, cid);

  elsif p_action = 'class.delete' then
    if cls.id is null then raise exception 'FORBIDDEN'; end if;
    if exists(select 1 from public.submissions where class_id = cid)
      or exists(select 1 from public.attendance_sessions where class_id = cid) then
      raise exception 'CLASS_HAS_HISTORY';
    end if;
    delete from public.app_sessions
    where student_id in (select id from public.students where class_id = cid);
    delete from public.classes where id = cid;

  elsif p_action = 'student.add' then
    if cls.id is null or jsonb_typeof(p_input->'students') is distinct from 'array' then
      raise exception 'INVALID_INPUT';
    end if;
    if jsonb_array_length(p_input->'students') not between 1 and 5 then
      raise exception 'INVALID_INPUT';
    end if;
    enrolled_day := today;
    if p_input ? 'enrolledOn' then
      if jsonb_typeof(p_input->'enrolledOn') is distinct from 'string'
        or p_input->>'enrolledOn' !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then
        raise exception 'INVALID_INPUT';
      end if;
      begin
        enrolled_day := (p_input->>'enrolledOn')::date;
      exception when others then
        raise exception 'INVALID_INPUT';
      end;
      if to_char(enrolled_day, 'YYYY-MM-DD') <> (p_input->>'enrolledOn') then
        raise exception 'INVALID_INPUT';
      end if;
    end if;
    for item in select value from jsonb_array_elements(p_input->'students') loop
      new_student := public.roster_insert_student(cid, item->>'fullName', item->>'note', item->>'pinHash');
      if p_input ? 'enrolledOn' then
        update public.enrollment_periods set from_date = enrolled_day where student_id = new_student.id;
      end if;
      bd := null;
      if item ? 'birthDate' then
        raw_bd := nullif(btrim(coalesce(item->>'birthDate', '')), '');
        if raw_bd is not null then
          if raw_bd !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then raise exception 'INVALID_INPUT'; end if;
          begin
            bd := raw_bd::date;
          exception when others then
            raise exception 'INVALID_INPUT';
          end;
          if to_char(bd, 'YYYY-MM-DD') <> raw_bd then raise exception 'INVALID_INPUT'; end if;
          update public.students set birth_date = bd where id = new_student.id;
        end if;
      end if;
      added := added || jsonb_build_array(jsonb_build_object(
        'id', new_student.id,
        'fullName', new_student.full_name,
        'birthDate', bd,
        'note', new_student.note
      ));
      pins := pins || jsonb_build_array(jsonb_build_object(
        'id', new_student.id,
        'classId', cid,
        'index', (item->>'pinIndex')::int,
        'counter', 0
      ));
    end loop;
    select jsonb_agg(jsonb_build_object(
      'id', s.id,
      'fullName', s.full_name,
      'birthDate', s.birth_date,
      'note', s.note
    ) order by e.ordinality)
    into added
    from jsonb_array_elements(added) with ordinality e(value, ordinality)
    join public.students s on s.id = (e.value->>'id')::uuid;
    result := jsonb_build_object(
      'added', added,
      'skipped', p_input->'skipped',
      'names', (select jsonb_agg(jsonb_build_object('id', id, 'fullName', full_name)) from public.students where class_id = cid)
    );
    affected := array_append(affected, cid);

  elsif p_action = 'student.update' then
    if st.id is null then raise exception 'FORBIDDEN'; end if;
    if p_input ? 'fullName' and p_input->>'fullName' <> st.full_name then
      if exists(
        select 1 from public.students
        where class_id = st.class_id and id <> sid
          and name_key = public.roster_name_key(p_input->>'fullName')
      ) then
        raise exception 'NAME_CONFLICT';
      end if;
      update public.students
      set full_name = p_input->>'fullName',
          source_name = p_input->>'fullName',
          name_key = public.roster_name_key(p_input->>'fullName')
      where id = sid;
    end if;
    if p_input ? 'note' then
      update public.students set note = p_input->>'note' where id = sid;
    end if;
    if p_input ? 'birthDate' then
      raw_bd := nullif(btrim(coalesce(p_input->>'birthDate', '')), '');
      if raw_bd is null then
        update public.students set birth_date = null where id = sid;
      else
        if raw_bd !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then raise exception 'INVALID_INPUT'; end if;
        begin
          bd := raw_bd::date;
        exception when others then
          raise exception 'INVALID_INPUT';
        end;
        if to_char(bd, 'YYYY-MM-DD') <> raw_bd then raise exception 'INVALID_INPUT'; end if;
        update public.students set birth_date = bd where id = sid;
      end if;
    end if;

  elsif p_action = 'student.delete' then
    if st.id is null then raise exception 'FORBIDDEN'; end if;
    if exists(select 1 from public.submissions where student_id = sid)
      or exists(select 1 from public.attendance_marks where student_id = sid)
      or exists(
        select 1 from public.attendance_sessions a
        where a.class_id = st.class_id and public.roster_student_active(sid, a.day)
      )
    then
      raise exception 'STUDENT_HAS_HISTORY';
    end if;
    delete from public.app_sessions where student_id = sid;
    delete from public.students where id = sid;

  elsif p_action = 'student.reset' then
    if st.id is null then raise exception 'FORBIDDEN'; end if;
    if not public.roster_student_active(sid, today) then raise exception 'CONFLICT'; end if;
    if st.pin_hash is distinct from p_input->>'previousHash' then raise exception 'CONFLICT'; end if;
    if p_input->>'pinHash' is null
      or p_input->>'pinHash' !~ '^ic3-pbkdf2\$1\$600000\$[a-f0-9]{32}\$[a-f0-9]{64}$' then
      raise exception 'INVALID_INPUT';
    end if;
    update public.students set pin_hash = p_input->>'pinHash' where id = sid;
    update public.app_sessions set revoked_at = now() where student_id = sid and revoked_at is null;
    result := jsonb_build_object('id', sid);
    pins := jsonb_build_array(jsonb_build_object(
      'id', sid,
      'classId', st.class_id,
      'index', 0,
      'counter', (p_input->>'pinCounter')::int
    ));
  else
    raise exception 'INVALID_INPUT';
  end if;

  foreach cid in array affected loop
    select c.school_id into rev_school from public.classes c where c.id = cid;
    if rev_school is not null then
      insert into public.resource_revisions(school_id, resource_key)
      values (rev_school, 'roster:' || cid)
      on conflict(school_id, resource_key) do update set revision = public.resource_revisions.revision + 1;
    end if;
  end loop;

  result := result || jsonb_build_object('_pins', pins);
  insert into public.teacher_import_receipts(teacher_id, request_id, fingerprint, result)
  values (uid, 'roster:' || p_request_id, p_fingerprint, result);
  return result;
exception when invalid_text_representation then
  raise exception 'INVALID_INPUT';
end $$;

-- Drop old signatures before recreating with optional p_school_id to avoid PostgREST overload ambiguity.
drop function if exists public.teacher_import_context(text);
create function public.teacher_import_context(p_token_hash text, p_school_id uuid default null)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
  a jsonb;
  uid uuid;
  is_admin boolean;
  target_school uuid;
begin
  a := public.auth_session(p_token_hash);
  if a is null then raise exception 'UNAUTHENTICATED'; end if;
  if a->>'kind' <> 'teacher' or (a->>'mustChangePassword')::boolean then
    raise exception 'FORBIDDEN';
  end if;
  uid := (a->>'id')::uuid;
  is_admin := (a->>'role' = 'admin');
  target_school := coalesce(p_school_id, (a->>'schoolId')::uuid);
  if not public.user_can_access_school(uid, target_school) then
    raise exception 'FORBIDDEN';
  end if;

  return jsonb_build_object(
    'classes', coalesce((
      select jsonb_agg(jsonb_build_object(
        'name', c.name,
        'grade', c.khoi,
        'owned', (is_admin or c.teacher_id = uid),
        'students', case
          when is_admin or c.teacher_id = uid then coalesce((
            select jsonb_agg(jsonb_build_object(
              'externalId', s.external_id,
              'sourceName', s.source_name,
              'fullName', s.full_name
            )) from public.students s where s.class_id = c.id
          ), '[]'::jsonb)
          else '[]'::jsonb
        end
      ))
      from public.classes c
      where c.school_id = target_school
    ), '[]'::jsonb),
    'topics', coalesce((
      select jsonb_agg(jsonb_build_object('externalId', external_id))
      from public.topics
      where owner_id = uid and external_id is not null
    ), '[]'::jsonb)
  );
end $$;

drop function if exists public.teacher_import_workbook(text, text, text, jsonb, jsonb, jsonb);
create function public.teacher_import_workbook(
  p_token_hash text,
  p_request_id text,
  p_fingerprint text,
  p_classes jsonb,
  p_topics jsonb,
  p_students jsonb,
  p_school_id uuid default null
)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  a jsonb;
  uid uuid;
  is_admin boolean;
  school uuid;
  item jsonb;
  cls public.classes;
  st public.students;
  old_receipt public.teacher_import_receipts;
  students_result jsonb := '[]';
  result jsonb;
  was_created boolean;
  topic_id text;
  bd date;
  raw_bd text;
begin
  perform pg_advisory_xact_lock(hashtextextended('bank:mutation', 0));
  a := public.auth_session(p_token_hash);
  if a is null then raise exception 'UNAUTHENTICATED'; end if;
  if a->>'kind' <> 'teacher' or (a->>'mustChangePassword')::boolean then
    raise exception 'FORBIDDEN';
  end if;
  uid := (a->>'id')::uuid;
  is_admin := (a->>'role' = 'admin');
  school := coalesce(p_school_id, (a->>'schoolId')::uuid);
  if not exists(select 1 from public.schools where id = school) then
    raise exception 'NOT_FOUND';
  end if;
  if not public.user_can_access_school(uid, school) then
    raise exception 'FORBIDDEN';
  end if;
  if p_request_id is null
    or p_request_id !~ '^[a-f0-9-]{36}$'
    or p_fingerprint is null
    or p_fingerprint !~ '^[a-f0-9]{64}$'
    or jsonb_typeof(p_classes) is distinct from 'array'
    or jsonb_typeof(p_topics) is distinct from 'array'
    or jsonb_typeof(p_students) is distinct from 'array' then
    raise exception 'INVALID_INPUT';
  end if;
  if jsonb_array_length(p_classes) > 2000
    or jsonb_array_length(p_topics) > 2000
    or jsonb_array_length(p_students) > 5 then
    raise exception 'INVALID_INPUT';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('excel-school:' || school::text, 0));
  select * into old_receipt from public.teacher_import_receipts where teacher_id = uid and request_id = p_request_id;
  if found then
    if old_receipt.fingerprint <> p_fingerprint then raise exception 'CONFLICT'; end if;
    return old_receipt.result;
  end if;

  for item in select value from jsonb_array_elements(p_classes) loop
    select * into cls from public.classes where school_id = school and name = item->>'name' for update;
    if found then
      if (not is_admin and cls.teacher_id <> uid) or cls.khoi <> (item->>'grade')::int then
        raise exception 'CONFLICT';
      end if;
      update public.classes set note = item->>'note' where id = cls.id;
    else
      insert into public.classes(school_id, teacher_id, khoi, name, note)
      values (school, uid, (item->>'grade')::int, item->>'name', item->>'note');
    end if;
  end loop;

  for item in select value from jsonb_array_elements(p_topics) loop
    topic_id := 'xlsx:' || uid::text || ':' || (item->>'externalId');
    insert into public.topics(id, khoi, chude, test, kind, owner_id, legacy_form_id, external_id)
    values (topic_id, (item->>'grade')::int, item->>'subject', item->>'title', 'teacher', uid, item->>'formId', item->>'externalId')
    on conflict(id) do update set
      khoi = excluded.khoi,
      chude = excluded.chude,
      test = excluded.test,
      legacy_form_id = excluded.legacy_form_id,
      ready = case
        when public.topics.legacy_form_id is distinct from excluded.legacy_form_id
          or public.topics.khoi <> excluded.khoi then false
        else public.topics.ready
      end
    where public.topics.owner_id = uid;
    if not found then raise exception 'CONFLICT'; end if;
    if not public.bank_test_can_edit(uid, topic_id) then raise exception 'FORBIDDEN'; end if;
  end loop;

  for item in select value from jsonb_array_elements(p_students) loop
    select * into cls from public.classes where school_id = school and name = item->>'className' for update;
    if not found or (not is_admin and cls.teacher_id <> uid) then
      raise exception 'FORBIDDEN';
    end if;
    bd := null;
    if item ? 'birthDate' then
      raw_bd := nullif(btrim(coalesce(item->>'birthDate', '')), '');
      if raw_bd is not null then
        if raw_bd !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then raise exception 'INVALID_INPUT'; end if;
        begin
          bd := raw_bd::date;
        exception when others then
          raise exception 'INVALID_INPUT';
        end;
        if to_char(bd, 'YYYY-MM-DD') <> raw_bd then raise exception 'INVALID_INPUT'; end if;
      end if;
    end if;
    select * into st from public.students where class_id = cls.id and external_id = item->>'externalId' for update;
    was_created := not found;
    if not was_created then
      if st.source_name is distinct from item->>'sourceName' or st.full_name is distinct from item->>'fullName' then
        raise exception 'CONFLICT';
      end if;
      update public.students set note = item->>'note', birth_date = coalesce(bd, birth_date) where id = st.id;
    else
      if item->>'pinHash' is null or item->>'pinHash' !~ '^ic3-pbkdf2\$1\$600000\$[a-f0-9]{32}\$[a-f0-9]{64}$' then
        raise exception 'INVALID_INPUT';
      end if;
      if exists(select 1 from public.students where class_id = cls.id and name_key = item->>'nameKey') then
        raise exception 'CONFLICT';
      end if;
      insert into public.students(class_id, external_id, source_name, full_name, name_key, note, pin_hash, birth_date)
      values (cls.id, item->>'externalId', item->>'sourceName', item->>'fullName', item->>'nameKey', item->>'note', item->>'pinHash', bd)
      returning * into st;
    end if;
    students_result := students_result || jsonb_build_array(jsonb_build_object(
      'id', st.id,
      'className', cls.name,
      'externalId', st.external_id,
      'fullName', st.full_name,
      'created', was_created
    ));
    if was_created then
      insert into public.resource_revisions(school_id, resource_key)
      values (school, 'roster:' || cls.id)
      on conflict(school_id, resource_key) do update set revision = public.resource_revisions.revision + 1;
    end if;
  end loop;

  result := jsonb_build_object('students', students_result);
  insert into public.teacher_import_receipts(teacher_id, request_id, fingerprint, result)
  values (uid, p_request_id, p_fingerprint, result);
  return result;
end $$;

drop function if exists public.teacher_period_times_get(text);
create function public.teacher_period_times_get(p_token_hash text, p_school_id uuid default null)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
  a jsonb;
  uid uuid;
  is_admin boolean;
  school uuid;
  result jsonb;
  parent_id uuid;
  by_school jsonb;
begin
  a := public.teacher_regular_actor(p_token_hash);
  uid := (a->>'id')::uuid;
  is_admin := (a->>'role' = 'admin');
  school := coalesce(p_school_id, (a->>'schoolId')::uuid);
  if not public.user_can_access_school(uid, school) then
    raise exception 'FORBIDDEN';
  end if;

  select s.parent_id into parent_id from public.schools s where s.id = school;
  select pt.times into result from public.school_period_times pt where pt.school_id = school;
  if result is null and parent_id is not null then
    select pt.times into result from public.school_period_times pt where pt.school_id = parent_id;
  end if;

  select coalesce(jsonb_object_agg(s.id::text, coalesce(pt.times, ptp.times, '["","","","","","","",""]'::jsonb)), '{}'::jsonb)
  into by_school
  from public.schools s
  left join public.school_period_times pt on pt.school_id = s.id
  left join public.school_period_times ptp on ptp.school_id = s.parent_id
  where is_admin
    or exists(select 1 from public.user_schools us where us.user_id = uid and us.school_id = s.id);

  return jsonb_build_object(
    'schoolId', school,
    'times', coalesce(result, '["","","","","","","",""]'::jsonb),
    'bySchool', coalesce(by_school, '{}'::jsonb)
  );
end $$;

drop function if exists public.teacher_period_times_save(text, jsonb);
create function public.teacher_period_times_save(
  p_token_hash text,
  p_times jsonb,
  p_school_id uuid default null
)
returns void language plpgsql security definer set search_path='' as $$
declare
  a jsonb;
  uid uuid;
  school uuid;
  item jsonb;
begin
  a := public.teacher_regular_actor(p_token_hash);
  uid := (a->>'id')::uuid;
  school := coalesce(p_school_id, (a->>'schoolId')::uuid);
  if not exists(select 1 from public.schools where id = school) then
    raise exception 'NOT_FOUND';
  end if;
  if not public.user_can_access_school(uid, school) then
    raise exception 'FORBIDDEN';
  end if;
  if jsonb_typeof(p_times) is distinct from 'array' or jsonb_array_length(p_times) <> 8 then
    raise exception 'INVALID_INPUT';
  end if;
  for item in select value from jsonb_array_elements(p_times) loop
    if jsonb_typeof(item) is distinct from 'string' or char_length(item#>>'{}') > 32 then
      raise exception 'INVALID_INPUT';
    end if;
  end loop;
  insert into public.school_period_times(school_id, times)
  values (school, p_times)
  on conflict(school_id) do update set times = excluded.times;
end $$;

drop function if exists public.teacher_settings(text);
create function public.teacher_settings(p_token_hash text, p_school_id uuid default null)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
  actor jsonb := public.teacher_regular_actor(p_token_hash);
  uid uuid := (actor->>'id')::uuid;
  is_admin boolean := (actor->>'role' = 'admin');
  target_school uuid := coalesce(p_school_id, (actor->>'schoolId')::uuid);
begin
  if not public.user_can_access_school(uid, target_school) then
    raise exception 'FORBIDDEN';
  end if;

  return (
    select jsonb_build_object(
      'schoolId', s.id,
      'school', jsonb_build_object('pin', s.require_pin, 'exam', s.exam_enabled, 'ai', s.ai_enabled),
      'classes', coalesce((
        select jsonb_agg(jsonb_build_object(
          'id', c.id,
          'name', c.name,
          'preferences', jsonb_build_object('pin', c.require_pin, 'exam', c.exam_enabled, 'ai', c.allow_ai),
          'effective', public.class_learning_policy(c.id)
        ) order by c.name, c.id)
        from public.classes c
        where c.school_id = s.id and (is_admin or c.teacher_id = uid)
      ), '[]'::jsonb)
    )
    from public.schools s
    where s.id = target_school
  );
end $$;

drop function if exists public.teacher_settings_change(text, uuid, text, boolean);
create function public.teacher_settings_change(
  p_token_hash text,
  p_class_id uuid,
  p_key text,
  p_enabled boolean,
  p_school_id uuid default null
)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  actor jsonb := public.teacher_regular_actor(p_token_hash);
  uid uuid := (actor->>'id')::uuid;
  is_admin boolean := (actor->>'role' = 'admin');
  school uuid := coalesce(p_school_id, (actor->>'schoolId')::uuid);
  s public.schools;
  c public.classes;
begin
  if p_key is null or p_key not in ('pin', 'exam', 'ai') or p_enabled is null then
    raise exception 'INVALID_INPUT';
  end if;
  if not public.user_can_access_school(uid, school) then
    raise exception 'FORBIDDEN';
  end if;

  select * into s from public.schools where id = school for update;
  if not found then raise exception 'NOT_FOUND'; end if;

  if p_class_id is null then
    if p_key = 'ai' and s.exam_enabled then raise exception 'CONFLICT'; end if;
    update public.schools
    set require_pin = case when p_key = 'pin' then p_enabled else require_pin end,
        exam_enabled = case when p_key = 'exam' then p_enabled else exam_enabled end,
        ai_enabled = case when p_key = 'ai' then p_enabled else ai_enabled end
    where id = school;
  else
    select * into c from public.classes
    where id = p_class_id and school_id = school and (is_admin or teacher_id = uid)
    for update;
    if not found then raise exception 'FORBIDDEN'; end if;
    if (p_key = 'ai' and (s.exam_enabled or c.exam_enabled or not s.ai_enabled))
      or (p_key = 'exam' and s.exam_enabled)
      or (p_key = 'pin' and not s.require_pin) then
      raise exception 'CONFLICT';
    end if;
    update public.classes
    set require_pin = case when p_key = 'pin' then p_enabled else require_pin end,
        exam_enabled = case when p_key = 'exam' then p_enabled else exam_enabled end,
        allow_ai = case when p_key = 'ai' then p_enabled else allow_ai end
    where id = c.id;
  end if;

  if p_key = 'pin' and p_enabled then
    update public.app_sessions x
    set revoked_at = now()
    from public.students st
    join public.classes cl on cl.id = st.class_id
    where x.student_id = st.id
      and cl.school_id = school
      and (p_class_id is null or cl.id = p_class_id)
      and cl.require_pin
      and x.roster_login
      and x.revoked_at is null;
  end if;

  return public.teacher_settings(p_token_hash, school);
end $$;

create or replace function public.public_classes()
returns jsonb language sql stable security definer set search_path='' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', c.id,
    'name', c.name,
    'khoi', c.khoi,
    'school', s.name,
    'schoolId', s.id,
    'schoolCode', s.code,
    'parentSchoolId', s.parent_id,
    'parentSchool', ps.name,
    'schoolLabel', case when ps.name is not null then ps.name || ' — ' || s.name else s.name end
  ) order by lower(coalesce(ps.name, s.name)), lower(s.name), c.name), '[]'::jsonb)
  from public.classes c
  join public.schools s on s.id = c.school_id
  left join public.schools ps on ps.id = s.parent_id
$$;

-- 7. Lockdown & grants for service_role only.
revoke all on function
  public.user_can_access_school(uuid, uuid),
  public.teacher_can_manage_class(text, uuid),
  public.bank_actor_can_read(uuid, uuid, text, uuid),
  public.teacher_schools_list(text),
  public.teacher_school_create(text, jsonb),
  public.teacher_school_update(text, uuid, jsonb),
  public.teacher_school_delete(text, uuid),
  public.teacher_users_list(text),
  public.teacher_user_create(text, jsonb),
  public.teacher_user_update(text, uuid, jsonb),
  public.teacher_user_reset_password(text, uuid, text),
  public.teacher_user_delete(text, uuid),
  public.teacher_catalog(text),
  public.teacher_roster_write(text, text, text, text, jsonb),
  public.teacher_import_context(text, uuid),
  public.teacher_import_workbook(text, text, text, jsonb, jsonb, jsonb, uuid),
  public.teacher_period_times_get(text, uuid),
  public.teacher_period_times_save(text, jsonb, uuid),
  public.teacher_settings(text, uuid),
  public.teacher_settings_change(text, uuid, text, boolean, uuid),
  public.public_classes(),
  public.auth_teacher_lookup(text),
  public.auth_session(text)
from public, anon, authenticated;

grant execute on function
  public.user_can_access_school(uuid, uuid),
  public.teacher_can_manage_class(text, uuid),
  public.bank_actor_can_read(uuid, uuid, text, uuid),
  public.teacher_schools_list(text),
  public.teacher_school_create(text, jsonb),
  public.teacher_school_update(text, uuid, jsonb),
  public.teacher_school_delete(text, uuid),
  public.teacher_users_list(text),
  public.teacher_user_create(text, jsonb),
  public.teacher_user_update(text, uuid, jsonb),
  public.teacher_user_reset_password(text, uuid, text),
  public.teacher_user_delete(text, uuid),
  public.teacher_catalog(text),
  public.teacher_roster_write(text, text, text, text, jsonb),
  public.teacher_import_context(text, uuid),
  public.teacher_import_workbook(text, text, text, jsonb, jsonb, jsonb, uuid),
  public.teacher_period_times_get(text, uuid),
  public.teacher_period_times_save(text, jsonb, uuid),
  public.teacher_settings(text, uuid),
  public.teacher_settings_change(text, uuid, text, boolean, uuid),
  public.public_classes(),
  public.auth_teacher_lookup(text),
  public.auth_session(text)
to service_role;

commit;
