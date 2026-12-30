-- Three student login modes (attendance, pin, free), Manager role & granular
-- teacher permissions, teacher profile fields (phone, note), and class_teachers
-- table for homeroom/subject teacher assignments.
begin;

-- 1. Three student login modes on public.classes (synced with locked boolean).
alter table public.classes
  add column if not exists login_mode text not null default 'attendance';

do $$
begin
  if exists (
    select 1 from pg_constraint
    where conrelid = 'public.classes'::regclass
      and conname = 'classes_login_mode_check'
  ) then
    alter table public.classes drop constraint classes_login_mode_check;
  end if;
  alter table public.classes
    add constraint classes_login_mode_check
    check (login_mode in ('attendance', 'pin', 'free'));
end $$;

update public.classes
set login_mode = case when locked then 'attendance' else 'pin' end
where login_mode is distinct from (case when locked then 'attendance' else 'pin' end);

-- 2. Extend public.users with manager role, phone, note, and granular permissions.
do $$
declare
  c record;
begin
  for c in
    select conname
    from pg_constraint
    where conrelid = 'public.users'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) ilike '%role%'
  loop
    execute format('alter table public.users drop constraint %I', c.conname);
  end loop;

  alter table public.users
    add constraint users_role_check
    check (role in ('admin', 'manager', 'teacher'));
end $$;

alter table public.users
  add column if not exists phone text not null default '',
  add column if not exists note text not null default '',
  add column if not exists permissions jsonb not null default '{}'::jsonb;

-- 3. Future-proof class_teachers table (homeroom / subject teacher assignments).
create table if not exists public.class_teachers (
  id uuid primary key default gen_random_uuid(),
  class_id uuid not null references public.classes(id) on delete cascade,
  teacher_id uuid not null references public.users(id) on delete restrict,
  assignment_role text not null default 'homeroom'
    check (assignment_role in ('homeroom', 'subject')),
  subject_name text not null default '',
  is_primary boolean not null default false,
  created_at timestamptz not null default now()
);

create unique index if not exists class_teachers_unique_homeroom_idx
  on public.class_teachers(class_id)
  where assignment_role = 'homeroom';

create unique index if not exists class_teachers_unique_assignment_idx
  on public.class_teachers(class_id, teacher_id, assignment_role, lower(btrim(subject_name)));

create index if not exists class_teachers_teacher_idx
  on public.class_teachers(teacher_id);

create index if not exists class_teachers_class_idx
  on public.class_teachers(class_id);

alter table public.class_teachers enable row level security;
revoke all on table public.class_teachers from public, anon, authenticated;
grant all on table public.class_teachers to service_role;

insert into public.class_teachers(class_id, teacher_id, assignment_role, subject_name, is_primary)
select id, teacher_id, 'homeroom', '', true
from public.classes
on conflict do nothing;

-- 4. Permission helper & validation helper.
create or replace function public.user_has_permission(p_user_id uuid, p_perm text)
returns boolean language sql stable security definer set search_path='' as $$
  select coalesce((
    select case
      when not u.active then false
      when u.role = 'admin' then true
      when u.permissions ? p_perm and jsonb_typeof(u.permissions->p_perm) = 'boolean'
        then (u.permissions->>p_perm)::boolean
      when u.role = 'manager'
        then p_perm in ('manage_teachers', 'manage_classes', 'manage_login', 'manage_bank', 'view_reports')
      else p_perm = 'manage_login'
    end
    from public.users u
    where u.id = p_user_id
  ), false)
$$;

create or replace function public.validate_user_permissions(p_permissions jsonb)
returns jsonb language plpgsql immutable set search_path='' as $$
declare
  k text;
  v jsonb;
  allowed text[] := array[
    'manage_schools',
    'manage_teachers',
    'manage_classes',
    'manage_login',
    'manage_bank',
    'view_reports'
  ];
  out_obj jsonb := '{}'::jsonb;
begin
  if p_permissions is null or jsonb_typeof(p_permissions) = 'null' then
    return '{}'::jsonb;
  end if;
  if jsonb_typeof(p_permissions) <> 'object' then
    raise exception 'INVALID_INPUT';
  end if;
  for k, v in select key, value from jsonb_each(p_permissions) loop
    if not (k = any(allowed)) or jsonb_typeof(v) <> 'boolean' then
      raise exception 'INVALID_INPUT';
    end if;
    out_obj := out_obj || jsonb_build_object(k, v);
  end loop;
  return out_obj;
end $$;

-- 5. Core auth & student login mode RPCs.
create or replace function public.auth_session(p_token_hash text)
returns jsonb language sql stable security definer set search_path='' as $$
  select case
    when s.kind = 'teacher' then jsonb_build_object(
      'kind', 'teacher',
      'id', u.id,
      'schoolId', u.school_id,
      'displayName', u.display_name,
      'role', u.role,
      'permissions', coalesce(u.permissions, '{}'::jsonb),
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
      or (s.kind = 'student' and st.id is not null and (not s.roster_login or c.login_mode in ('attendance', 'free'))))
$$;

create or replace function public.auth_create_session(
  p_kind text,
  p_actor_id uuid,
  p_token_hash text,
  p_credential_hash text,
  p_login_subject text,
  p_login_window timestamptz
)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  current_hash text;
  cls uuid;
  login_name text;
  expected_subject text;
begin
  if p_kind = 'teacher' then
    select password_hash, username into current_hash, login_name
    from public.users
    where id = p_actor_id and active = true
    for update;
    expected_subject := 'teacher:' || encode(sha256(convert_to(login_name, 'UTF8')), 'hex');
  elsif p_kind = 'student' then
    select class_id into cls from public.students where id = p_actor_id;
    perform id from public.classes where id = cls and login_mode = 'pin' for share;
    if not found then raise exception 'FORBIDDEN'; end if;
    select pin_hash into current_hash
    from public.students
    where id = p_actor_id and class_id = cls
    for update;
    expected_subject := 'student:' || p_actor_id::text;
  else
    raise exception 'FORBIDDEN';
  end if;
  if current_hash is null or current_hash is distinct from p_credential_hash then
    raise exception 'UNAUTHENTICATED';
  end if;
  if p_login_subject is distinct from expected_subject or p_login_window is null then
    raise exception 'INVALID_INPUT';
  end if;
  insert into public.app_sessions(token_hash, kind, user_id, student_id, expires_at)
  values(
    p_token_hash,
    p_kind,
    case when p_kind = 'teacher' then p_actor_id end,
    case when p_kind = 'student' then p_actor_id end,
    now() + interval '12 hours'
  );
  update public.login_attempts
  set attempts = greatest(attempts - 1, 0)
  where subject = expected_subject and window_start = p_login_window;
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.class_learning_policy(p_class_id uuid)
returns jsonb language sql stable security definer set search_path='' as $$
  select jsonb_build_object(
    'pin', (c.login_mode = 'pin'),
    'loginMode', c.login_mode,
    'exam', s.exam_enabled or c.exam_enabled,
    'ai', s.ai_enabled and c.allow_ai and not (s.exam_enabled or c.exam_enabled)
  )
  from public.classes c
  join public.schools s on s.id = c.school_id
  where c.id = p_class_id
$$;

create or replace function public.teacher_student_roster_allowed(
  p_student_id uuid,
  p_class_id uuid,
  p_day date
)
returns boolean language sql stable security definer set search_path='' as $$
  select exists(
    select 1
    from public.students s
    join public.classes c on c.id = s.class_id
    where s.id = p_student_id
      and s.class_id = p_class_id
      and public.roster_student_active(s.id, p_day)
      and (
        c.login_mode <> 'attendance'
        or exists(
          select 1 from (
            select x.*
            from public.attendance_sessions x
            where x.class_id = c.id and x.day = p_day
            order by
              case when exists(select 1 from public.attendance_sessions blank where blank.class_id = x.class_id and blank.day = x.day and blank.slot = '')
                then extract(epoch from x.saved_at) end desc,
              case when not exists(select 1 from public.attendance_sessions blank where blank.class_id = x.class_id and blank.day = x.day and blank.slot = '')
                then array_position(array['S1','S2','S3','S4','S5','C1','C2','C3']::text[], x.slot) end desc,
              x.saved_at desc,
              x.n desc
            limit 1
          ) selected
          where (selected.make_up_for is null or selected.make_up_for < p_day)
            and not exists(
              select 1 from public.attendance_marks m
              where m.session_id = selected.id and m.student_id = s.id and m.status = 'absent'
            )
            and (selected.make_up_for is null or not exists(
              select 1 from public.enrollment_periods e
              where e.student_id = s.id and e.from_date is not null and e.from_date > selected.make_up_for
            ))
        )
      )
  )
$$;

create or replace function public.public_students(p_class_id uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
  today date := (now() at time zone 'Asia/Ho_Chi_Minh')::date;
  v_login_mode text;
  has_session boolean;
  selected_id uuid;
begin
  select c.login_mode into v_login_mode from public.classes c where c.id = p_class_id;
  if not found then
    return jsonb_build_object('status', 'chua', 'students', '[]'::jsonb);
  end if;
  select x.id into selected_id
  from public.attendance_sessions x
  where x.class_id = p_class_id and x.day = today
  order by
    case when exists(select 1 from public.attendance_sessions blank where blank.class_id = x.class_id and blank.day = x.day and blank.slot = '')
      then extract(epoch from x.saved_at) end desc,
    case when not exists(select 1 from public.attendance_sessions blank where blank.class_id = x.class_id and blank.day = x.day and blank.slot = '')
      then array_position(array['S1','S2','S3','S4','S5','C1','C2','C3']::text[], x.slot) end desc,
    x.saved_at desc,
    x.n desc
  limit 1;
  has_session := selected_id is not null;
  if v_login_mode = 'attendance' and not has_session then
    return jsonb_build_object('status', 'chua', 'students', '[]'::jsonb);
  end if;
  return jsonb_build_object(
    'status', 'open',
    'students', coalesce((
      select jsonb_agg(jsonb_build_object('id', s.id, 'fullName', s.full_name) order by s.full_name, s.id)
      from public.students s
      where s.class_id = p_class_id
        and public.teacher_student_roster_allowed(s.id, p_class_id, today)
    ), '[]'::jsonb)
  );
end $$;

create or replace function public.login_roster(p_class_id uuid)
returns jsonb language sql stable security definer set search_path='' as $$
  select public.public_students(p_class_id)
    || jsonb_build_object(
      'pinRequired', coalesce((public.class_learning_policy(p_class_id)->>'pin')::boolean, true),
      'loginMode', coalesce(public.class_learning_policy(p_class_id)->>'loginMode', 'attendance')
    )
$$;

-- 6. Class access, catalog, attendance, roster write, and bulk login mode RPC.
create or replace function public.teacher_can_manage_class(p_token_hash text, p_class_id uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
  a jsonb;
  uid uuid;
begin
  a := public.auth_session(p_token_hash);
  if a is null then raise exception 'UNAUTHENTICATED'; end if;
  if a->>'kind' <> 'teacher' or (a->>'mustChangePassword')::boolean then
    raise exception 'FORBIDDEN';
  end if;
  uid := (a->>'id')::uuid;
  if not exists(
    select 1 from public.classes c
    where c.id = p_class_id
      and (
        a->>'role' = 'admin'
        or c.teacher_id = uid
        or exists(select 1 from public.class_teachers ct where ct.class_id = c.id and ct.teacher_id = uid)
        or (public.user_has_permission(uid, 'manage_classes') and public.user_can_access_school(uid, c.school_id))
      )
  ) then
    raise exception 'FORBIDDEN';
  end if;
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.teacher_catalog(p_token_hash text)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
  a jsonb;
  uid uuid;
  is_admin boolean;
  can_view_school_classes boolean;
begin
  a := public.teacher_content_actor(p_token_hash);
  uid := (a->>'id')::uuid;
  is_admin := (a->>'role' = 'admin');
  can_view_school_classes := (
    public.user_has_permission(uid, 'manage_classes')
    or (a->>'role' = 'manager' and public.user_has_permission(uid, 'manage_login'))
  );

  return jsonb_build_object(
    'classes', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', c.id,
        'name', c.name,
        'grade', c.khoi,
        'note', c.note,
        'locked', c.locked,
        'loginMode', c.login_mode,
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
      where is_admin
        or c.teacher_id = uid
        or exists(select 1 from public.class_teachers ct where ct.class_id = c.id and ct.teacher_id = uid)
        or (can_view_school_classes and public.user_can_access_school(uid, c.school_id))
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
      where is_admin
        or c.teacher_id = uid
        or exists(select 1 from public.class_teachers ct where ct.class_id = c.id and ct.teacher_id = uid)
        or (can_view_school_classes and public.user_can_access_school(uid, c.school_id))
    ), '[]'::jsonb),
    'topics', public.teacher_question_bank_get(p_token_hash)->'tests'
  );
end $$;

create or replace function public.teacher_attendance_get(p_token_hash text, p_class_id uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
  a jsonb;
  result jsonb;
begin
  a := public.teacher_regular_actor(p_token_hash);
  perform public.teacher_can_manage_class(p_token_hash, p_class_id);
  select jsonb_build_object(
    'locked', c.locked,
    'loginMode', c.login_mode,
    'students', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', s.id,
        'fullName', s.full_name,
        'periods', coalesce((
          select jsonb_agg(jsonb_build_object('from', e.from_date, 'off', e.off_date) order by e.from_date nulls first, e.off_date nulls last)
          from public.enrollment_periods e
          where e.student_id = s.id
        ), '[]'::jsonb)
      ) order by s.full_name, s.id)
      from public.students s
      where s.class_id = c.id
    ), '[]'::jsonb),
    'sessions', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', x.id,
        'day', x.day,
        'n', x.n,
        'slot', x.slot,
        'periods', x.periods,
        'makeUpFor', x.make_up_for,
        'absent', coalesce((select jsonb_agg(m.student_id order by m.student_id) from public.attendance_marks m where m.session_id = x.id and m.status = 'absent'), '[]'::jsonb),
        'unknown', coalesce((select jsonb_agg(m.student_id order by m.student_id) from public.attendance_marks m where m.session_id = x.id and m.status = 'unknown'), '[]'::jsonb),
        'source', x.source,
        'savedAt', floor(extract(epoch from x.saved_at) * 1000)::bigint
      ) order by x.day, x.n)
      from public.attendance_sessions x
      where x.class_id = c.id
    ), '[]'::jsonb)
  ) into result
  from public.classes c
  where c.id = p_class_id;
  if result is null then raise exception 'NOT_FOUND'; end if;
  return result;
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
  can_assign_teacher boolean;
  school uuid;
  target_school uuid;
  target_teacher uuid;
  v_login_mode text;
  v_locked boolean;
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
  can_assign_teacher := (is_admin or public.user_has_permission(uid, 'manage_classes'));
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
      if not can_assign_teacher and target_teacher <> uid then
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
    if p_input ? 'loginMode' then
      v_login_mode := p_input->>'loginMode';
      if v_login_mode not in ('attendance', 'pin', 'free') then
        raise exception 'INVALID_INPUT';
      end if;
      v_locked := (v_login_mode = 'attendance');
    elsif p_input ? 'locked' then
      v_locked := coalesce((p_input->>'locked')::boolean, true);
      v_login_mode := case when v_locked then 'attendance' else 'pin' end;
    else
      v_login_mode := 'attendance';
      v_locked := true;
    end if;
    insert into public.classes(school_id, teacher_id, khoi, name, note, locked, login_mode)
    values (
      target_school,
      target_teacher,
      (p_input->>'khoi')::smallint,
      p_input->>'name',
      coalesce(p_input->>'note', ''),
      v_locked,
      v_login_mode
    ) returning * into cls;
    insert into public.class_teachers(class_id, teacher_id, assignment_role, subject_name, is_primary)
    values (cls.id, target_teacher, 'homeroom', '', true)
    on conflict (class_id) where assignment_role = 'homeroom'
    do update set teacher_id = excluded.teacher_id, is_primary = true;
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
      if not can_assign_teacher and target_teacher <> cls.teacher_id then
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
    if p_input ? 'loginMode' then
      v_login_mode := p_input->>'loginMode';
      if v_login_mode not in ('attendance', 'pin', 'free') then
        raise exception 'INVALID_INPUT';
      end if;
      v_locked := (v_login_mode = 'attendance');
    elsif p_input ? 'locked' then
      v_locked := coalesce((p_input->>'locked')::boolean, cls.locked);
      v_login_mode := case when v_locked then 'attendance' else 'pin' end;
    else
      v_login_mode := cls.login_mode;
      v_locked := cls.locked;
    end if;
    update public.classes
    set school_id = target_school,
        teacher_id = target_teacher,
        name = coalesce(p_input->>'name', name),
        khoi = coalesce((p_input->>'khoi')::smallint, khoi),
        note = coalesce(p_input->>'note', note),
        locked = v_locked,
        login_mode = v_login_mode
    where id = cid;
    if target_teacher is distinct from cls.teacher_id then
      insert into public.class_teachers(class_id, teacher_id, assignment_role, subject_name, is_primary)
      values (cid, target_teacher, 'homeroom', '', true)
      on conflict (class_id) where assignment_role = 'homeroom'
      do update set teacher_id = excluded.teacher_id, is_primary = true;
    end if;
    if v_login_mode = 'attendance' and cls.login_mode is distinct from 'attendance' then
      update public.app_sessions
      set revoked_at = now()
      where student_id in (select id from public.students where class_id = cid)
        and revoked_at is null;
    elsif v_login_mode = 'pin' and cls.login_mode is distinct from 'pin' then
      update public.app_sessions
      set revoked_at = now()
      where student_id in (select id from public.students where class_id = cid)
        and roster_login = true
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

create or replace function public.teacher_class_login_mode_set(
  p_token_hash text,
  p_class_ids uuid[],
  p_login_mode text
)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  a jsonb;
  uid uuid;
  u_role text;
  cid uuid;
  cls public.classes;
  updated_count int := 0;
begin
  a := public.teacher_regular_actor(p_token_hash);
  uid := (a->>'id')::uuid;
  u_role := a->>'role';

  if p_login_mode is null or p_login_mode not in ('attendance', 'pin', 'free') then
    raise exception 'INVALID_INPUT';
  end if;
  if p_class_ids is null or cardinality(p_class_ids) not between 1 and 500 then
    raise exception 'INVALID_INPUT';
  end if;
  if not public.user_has_permission(uid, 'manage_login') then
    raise exception 'FORBIDDEN';
  end if;

  for cid in select distinct x from unnest(p_class_ids) x where x is not null loop
    select * into cls from public.classes where id = cid for update;
    if not found then raise exception 'NOT_FOUND'; end if;

    if not (
      u_role = 'admin'
      or cls.teacher_id = uid
      or exists(select 1 from public.class_teachers ct where ct.class_id = cls.id and ct.teacher_id = uid)
      or (u_role = 'manager' and public.user_can_access_school(uid, cls.school_id))
      or (public.user_has_permission(uid, 'manage_classes') and public.user_can_access_school(uid, cls.school_id))
    ) then
      raise exception 'FORBIDDEN';
    end if;

    update public.classes
    set login_mode = p_login_mode,
        locked = (p_login_mode = 'attendance')
    where id = cls.id;

    if p_login_mode = 'attendance' and cls.login_mode is distinct from 'attendance' then
      update public.app_sessions
      set revoked_at = now()
      where student_id in (select id from public.students where class_id = cls.id)
        and revoked_at is null;
    elsif p_login_mode = 'pin' and cls.login_mode is distinct from 'pin' then
      update public.app_sessions
      set revoked_at = now()
      where student_id in (select id from public.students where class_id = cls.id)
        and roster_login = true
        and revoked_at is null;
    end if;

    insert into public.resource_revisions(school_id, resource_key)
    values (cls.school_id, 'roster:' || cls.id)
    on conflict(school_id, resource_key) do update set revision = public.resource_revisions.revision + 1;

    updated_count := updated_count + 1;
  end loop;

  return jsonb_build_object('updated', updated_count, 'loginMode', p_login_mode);
end $$;

-- 7. Schools RPCs respecting manage_schools / manage_teachers permissions.
create or replace function public.teacher_schools_list(p_token_hash text)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
  a jsonb;
  uid uuid;
  sid uuid;
  is_admin boolean;
  can_manage_schools boolean;
  can_add_teacher boolean;
begin
  a := public.auth_session(p_token_hash);
  if a is null then raise exception 'UNAUTHENTICATED'; end if;
  if a->>'kind' <> 'teacher' or (a->>'mustChangePassword')::boolean then
    raise exception 'FORBIDDEN';
  end if;
  uid := (a->>'id')::uuid;
  select school_id, (role = 'admin') into sid, is_admin
  from public.users where id = uid;
  can_manage_schools := coalesce(is_admin, false) or public.user_has_permission(uid, 'manage_schools');
  can_add_teacher := coalesce(is_admin, false) or public.user_has_permission(uid, 'manage_teachers');

  return jsonb_build_object(
    'canManage', can_manage_schools,
    'canAddTeacher', can_add_teacher,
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
  if not public.user_has_permission(uid, 'manage_schools') then raise exception 'FORBIDDEN'; end if;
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
  if not public.user_has_permission(uid, 'manage_schools') then raise exception 'FORBIDDEN'; end if;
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
  my_school uuid;
begin
  a := public.auth_session(p_token_hash);
  if a is null then raise exception 'UNAUTHENTICATED'; end if;
  if a->>'kind' <> 'teacher' or (a->>'mustChangePassword')::boolean then
    raise exception 'FORBIDDEN';
  end if;
  uid := (a->>'id')::uuid;
  if not public.user_has_permission(uid, 'manage_schools') then raise exception 'FORBIDDEN'; end if;
  select school_id into my_school from public.users where id = uid;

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

-- 8. Teacher / Manager / Admin user & permission management RPCs.
create or replace function public.teacher_users_list(p_token_hash text)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
  a jsonb;
  uid uuid;
  u_role text;
  is_admin boolean;
  can_manage_teachers boolean;
begin
  a := public.auth_session(p_token_hash);
  if a is null then raise exception 'UNAUTHENTICATED'; end if;
  if a->>'kind' <> 'teacher' or (a->>'mustChangePassword')::boolean then
    raise exception 'FORBIDDEN';
  end if;
  uid := (a->>'id')::uuid;
  select role into u_role from public.users where id = uid;
  is_admin := (u_role = 'admin');
  can_manage_teachers := is_admin or public.user_has_permission(uid, 'manage_teachers');
  if not can_manage_teachers then raise exception 'FORBIDDEN'; end if;

  return jsonb_build_object(
    'currentUserId', uid,
    'canManagePermissions', is_admin,
    'canManageTeachers', can_manage_teachers,
    'users', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', u.id,
        'username', u.username,
        'displayName', u.display_name,
        'phone', coalesce(u.phone, ''),
        'note', coalesce(u.note, ''),
        'role', u.role,
        'permissions', coalesce(u.permissions, '{}'::jsonb),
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
          or exists(select 1 from public.class_teachers ct where ct.teacher_id = u.id)
          or exists(select 1 from public.topics t where t.owner_id = u.id)
          or exists(select 1 from public.bank_programs bp where bp.owner_id = u.id)
        )
      ) order by (case u.role when 'admin' then 0 when 'manager' then 1 else 2 end), lower(u.display_name), lower(u.username))
      from public.users u
      where is_admin
        or (
          u.role <> 'admin'
          and exists(
            select 1
            from public.user_schools target_us
            where target_us.user_id = u.id
              and public.user_can_access_school(uid, target_us.school_id)
          )
        )
    ), '[]'::jsonb)
  );
end $$;

create or replace function public.teacher_user_create(p_token_hash text, p_input jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  a jsonb;
  uid uuid;
  is_admin boolean;
  v_username text;
  v_display_name text;
  v_phone text;
  v_note text;
  v_role text;
  v_permissions jsonb := '{}'::jsonb;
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
  is_admin := (a->>'role' = 'admin');
  if not (is_admin or public.user_has_permission(uid, 'manage_teachers')) then
    raise exception 'FORBIDDEN';
  end if;
  if jsonb_typeof(p_input) is distinct from 'object' then raise exception 'INVALID_INPUT'; end if;

  v_username := btrim(coalesce(p_input->>'username', ''));
  v_display_name := btrim(coalesce(p_input->>'displayName', ''));
  v_phone := btrim(coalesce(p_input->>'phone', ''));
  v_note := btrim(coalesce(p_input->>'note', ''));
  v_role := coalesce(p_input->>'role', 'teacher');
  v_password_hash := p_input->>'passwordHash';

  if not is_admin then
    if v_role <> 'teacher' or (p_input ? 'permissions' and jsonb_typeof(p_input->'permissions') <> 'null') then
      raise exception 'FORBIDDEN';
    end if;
  elsif p_input ? 'permissions' then
    v_permissions := public.validate_user_permissions(p_input->'permissions');
  end if;

  if v_username !~ '^[a-zA-Z0-9._-]{3,80}$'
    or char_length(v_display_name) not between 1 and 120
    or char_length(v_phone) > 30
    or char_length(v_note) > 1000
    or v_role not in ('admin', 'manager', 'teacher')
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
  if not is_admin and exists(
    select 1 from unnest(v_school_ids) x
    where not public.user_can_access_school(uid, x)
  ) then
    raise exception 'FORBIDDEN';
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

  insert into public.users(school_id, username, password_hash, display_name, phone, note, role, permissions, must_change_password, active)
  values (v_primary_school, v_username, v_password_hash, v_display_name, v_phone, v_note, v_role, v_permissions, true, true)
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
  is_admin boolean;
  u public.users;
  v_display_name text;
  v_phone text;
  v_note text;
  v_role text;
  v_permissions jsonb;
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
  is_admin := (a->>'role' = 'admin');
  if not (is_admin or public.user_has_permission(uid, 'manage_teachers')) then
    raise exception 'FORBIDDEN';
  end if;
  if jsonb_typeof(p_input) is distinct from 'object' then raise exception 'INVALID_INPUT'; end if;

  select * into u from public.users where id = p_user_id for update;
  if not found then raise exception 'NOT_FOUND'; end if;

  if not is_admin then
    if u.role <> 'teacher' then raise exception 'FORBIDDEN'; end if;
    if p_input ? 'role' or p_input ? 'permissions' or p_input ? 'active' then
      raise exception 'FORBIDDEN';
    end if;
    if not exists(
      select 1 from public.user_schools us
      where us.user_id = p_user_id and public.user_can_access_school(uid, us.school_id)
    ) then
      raise exception 'FORBIDDEN';
    end if;
  end if;

  v_display_name := btrim(coalesce(case when p_input ? 'displayName' then p_input->>'displayName' else u.display_name end, ''));
  v_phone := btrim(coalesce(case when p_input ? 'phone' then p_input->>'phone' else u.phone end, ''));
  v_note := btrim(coalesce(case when p_input ? 'note' then p_input->>'note' else u.note end, ''));
  v_role := case when p_input ? 'role' then p_input->>'role' else u.role end;
  v_permissions := case when p_input ? 'permissions' then public.validate_user_permissions(p_input->'permissions') else coalesce(u.permissions, '{}'::jsonb) end;
  v_active := case when p_input ? 'active' then (p_input->>'active')::boolean else u.active end;

  if char_length(v_display_name) not between 1 and 120
    or char_length(v_phone) > 30
    or char_length(v_note) > 1000
    or v_role not in ('admin', 'manager', 'teacher')
    or v_active is null then
    raise exception 'INVALID_INPUT';
  end if;

  if p_user_id = uid and (v_active = false or v_role <> u.role) then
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
    if not is_admin and exists(
      select 1 from unnest(v_school_ids) x
      where not public.user_can_access_school(uid, x)
    ) then
      raise exception 'FORBIDDEN';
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
      if not is_admin and not public.user_can_access_school(uid, v_primary_school) then
        raise exception 'FORBIDDEN';
      end if;
      insert into public.user_schools(user_id, school_id)
      values (p_user_id, v_primary_school)
      on conflict do nothing;
    end if;
  end if;

  update public.users
  set display_name = v_display_name,
      phone = v_phone,
      note = v_note,
      role = v_role,
      permissions = v_permissions,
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
  is_admin boolean;
  u public.users;
begin
  a := public.auth_session(p_token_hash);
  if a is null then raise exception 'UNAUTHENTICATED'; end if;
  if a->>'kind' <> 'teacher' or (a->>'mustChangePassword')::boolean then
    raise exception 'FORBIDDEN';
  end if;
  uid := (a->>'id')::uuid;
  is_admin := (a->>'role' = 'admin');
  if not (is_admin or public.user_has_permission(uid, 'manage_teachers')) then
    raise exception 'FORBIDDEN';
  end if;

  select * into u from public.users where id = p_user_id for update;
  if not found then raise exception 'NOT_FOUND'; end if;
  if not is_admin then
    if u.role <> 'teacher' then raise exception 'FORBIDDEN'; end if;
    if not exists(
      select 1 from public.user_schools us
      where us.user_id = p_user_id and public.user_can_access_school(uid, us.school_id)
    ) then
      raise exception 'FORBIDDEN';
    end if;
  end if;

  if p_password_hash is null
    or p_password_hash !~ '^ic3-pbkdf2\$1\$600000\$[a-f0-9]{32}\$[a-f0-9]{64}$' then
    raise exception 'INVALID_INPUT';
  end if;

  update public.users
  set password_hash = p_password_hash,
      must_change_password = true
  where id = p_user_id;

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
  is_admin boolean;
  u public.users;
begin
  a := public.auth_session(p_token_hash);
  if a is null then raise exception 'UNAUTHENTICATED'; end if;
  if a->>'kind' <> 'teacher' or (a->>'mustChangePassword')::boolean then
    raise exception 'FORBIDDEN';
  end if;
  uid := (a->>'id')::uuid;
  is_admin := (a->>'role' = 'admin');
  if not (is_admin or public.user_has_permission(uid, 'manage_teachers')) then
    raise exception 'FORBIDDEN';
  end if;
  if p_user_id = uid then raise exception 'CANNOT_MODIFY_SELF'; end if;

  select * into u from public.users where id = p_user_id for update;
  if not found then raise exception 'NOT_FOUND'; end if;
  if not is_admin then
    if u.role <> 'teacher' then raise exception 'FORBIDDEN'; end if;
    if not exists(
      select 1 from public.user_schools us
      where us.user_id = p_user_id and public.user_can_access_school(uid, us.school_id)
    ) then
      raise exception 'FORBIDDEN';
    end if;
  end if;

  if exists(select 1 from public.classes where teacher_id = p_user_id)
    or exists(select 1 from public.class_teachers where teacher_id = p_user_id)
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

-- 9. Lock down execute privileges on all new and replaced functions.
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
        'user_has_permission',
        'validate_user_permissions',
        'auth_session',
        'auth_create_session',
        'class_learning_policy',
        'teacher_student_roster_allowed',
        'public_students',
        'login_roster',
        'teacher_can_manage_class',
        'teacher_catalog',
        'teacher_attendance_get',
        'teacher_roster_write',
        'teacher_class_login_mode_set',
        'teacher_schools_list',
        'teacher_school_create',
        'teacher_school_update',
        'teacher_school_delete',
        'teacher_users_list',
        'teacher_user_create',
        'teacher_user_update',
        'teacher_user_reset_password',
        'teacher_user_delete'
      )
  loop
    execute format('revoke all on function %s from public, anon, authenticated', f.signature);
    execute format('grant execute on function %s to service_role', f.signature);
  end loop;
end $$;

commit;
