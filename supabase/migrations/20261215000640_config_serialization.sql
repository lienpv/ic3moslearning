
-- Serialize replace-all configuration and attendance deletion with existing writers.
create or replace function public.teacher_timetable_save(p_token_hash text,p_versions jsonb)
returns void language plpgsql security definer set search_path='' as $$
declare a jsonb;uid uuid;item jsonb;v_date date;v_cells jsonb;v_day text;v_cell jsonb;
begin
 a:=public.teacher_regular_actor(p_token_hash);uid:=(a->>'id')::uuid;
 perform id from public.users where id=uid for update;
 if jsonb_typeof(p_versions) is distinct from 'array' or jsonb_array_length(p_versions)>50 then raise exception 'INVALID_INPUT';end if;
 if exists(select 1 from jsonb_array_elements(p_versions) as versions(value) group by value->>'from' having count(*)>1) then raise exception 'CONFLICT';end if;
 for item in select value from jsonb_array_elements(p_versions) loop
  if jsonb_typeof(item) is distinct from 'object' or jsonb_typeof(item->'name') is distinct from 'string'
   or char_length(btrim(item->>'name')) not between 1 and 120 or jsonb_typeof(item->'from') is distinct from 'string'
   or coalesce(item->>'from','') !~ '^\d{4}-\d{2}-\d{2}$'
   or jsonb_typeof(item->'cells') is distinct from 'object' then raise exception 'INVALID_INPUT';end if;
  begin v_date:=(item->>'from')::date;
  exception when datetime_field_overflow or invalid_datetime_format then raise exception 'INVALID_INPUT';end;
  if to_char(v_date,'YYYY-MM-DD')<>(item->>'from') then raise exception 'INVALID_INPUT';end if;
  v_cells:=item->'cells';
  foreach v_day in array array['1','2','3','4','5'] loop
   if jsonb_typeof(v_cells->v_day) is distinct from 'array' or jsonb_array_length(v_cells->v_day)<>8 then raise exception 'INVALID_INPUT';end if;
   for v_cell in select value from jsonb_array_elements(v_cells->v_day) loop
    if jsonb_typeof(v_cell) is distinct from 'string' then raise exception 'INVALID_INPUT';end if;
   end loop;
  end loop;
 end loop;
 delete from public.timetable_versions where owner_id=uid;
 for item in select value from jsonb_array_elements(p_versions) loop
  insert into public.timetable_versions(owner_id,name,from_date,cells)
   values(uid,btrim(item->>'name'),(item->>'from')::date,item->'cells');
 end loop;
end$$;
create or replace function public.teacher_attendance_delete(p_token_hash text,p_class_id uuid,p_session_id uuid)
returns void language plpgsql security definer set search_path='' as $$
declare a jsonb;
begin
 a:=public.teacher_regular_actor(p_token_hash);
 perform public.teacher_can_manage_class(p_token_hash,p_class_id);
 perform 1 from public.classes where id=p_class_id for update;
 delete from public.attendance_sessions where id=p_session_id and class_id=p_class_id;
 if not found then raise exception 'NOT_FOUND';end if;
end$$;
