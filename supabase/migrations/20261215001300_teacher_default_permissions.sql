-- Update default permissions for the teacher role:
-- manage_classes, manage_login, manage_bank, view_reports default to true.
begin;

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
      else p_perm in ('manage_classes', 'manage_login', 'manage_bank', 'view_reports')
    end
    from public.users u
    where u.id = p_user_id
  ), false)
$$;

revoke all on function public.user_has_permission(uuid, text) from public, anon, authenticated;
grant execute on function public.user_has_permission(uuid, text) to service_role;

commit;
