-- Exclude system admin accounts from school teacher headcounts in teacher_schools_list.
begin;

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
            select us.user_id
            from public.user_schools us
            join public.users u on u.id = us.user_id
            where us.school_id = s.id and u.role <> 'admin'
            union
            select u.id
            from public.users u
            where u.school_id = s.id and u.role <> 'admin'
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

revoke all on function public.teacher_schools_list(text) from public, anon, authenticated;
grant execute on function public.teacher_schools_list(text) to service_role;

commit;
