create table public.timetable_versions (
 id uuid primary key default gen_random_uuid(),
 owner_id uuid not null references public.users,
 name text not null,
 from_date date not null,
 cells jsonb not null,
 unique(owner_id,from_date)
);
create table public.school_period_times (
 school_id uuid primary key references public.schools,
 times jsonb not null
);
create table public.headcount_notes (
 class_id uuid not null references public.classes on delete cascade,
 month text not null,
 note text not null,
 unique(class_id,month)
);
alter table public.timetable_versions enable row level security;
alter table public.school_period_times enable row level security;
alter table public.headcount_notes enable row level security;
revoke all on public.timetable_versions from public,anon,authenticated;
revoke all on public.school_period_times from public,anon,authenticated;
revoke all on public.headcount_notes from public,anon,authenticated;
grant all on public.timetable_versions to service_role;
grant all on public.school_period_times to service_role;
grant all on public.headcount_notes to service_role;

create function public.teacher_stats_teaching(p_token_hash text,p_month text)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare actor jsonb;uid uuid;school uuid;begin
 actor:=public.auth_session(p_token_hash);if actor is null then raise exception 'UNAUTHENTICATED';end if;
 if actor->>'kind'<>'teacher' or (actor->>'mustChangePassword')::boolean then raise exception 'FORBIDDEN';end if;
 if p_month !~ '^\d{4}-\d{2}$' then raise exception 'INVALID_INPUT';end if;
 uid:=(actor->>'id')::uuid;school:=(actor->>'schoolId')::uuid;
 return jsonb_build_object(
  'month',p_month,'today',(now() at time zone 'Asia/Ho_Chi_Minh')::date,
  'sessions',coalesce((select jsonb_agg(jsonb_build_object(
   'day',a.day,'className',c.name,'slot',a.slot,'periods',a.periods,'makeUp',a.make_up_for is not null)
   order by a.day,a.n) from public.attendance_sessions a join public.classes c on c.id=a.class_id
   where c.teacher_id=uid and to_char(a.day,'YYYY-MM')=p_month),'[]'::jsonb),
  'versions',coalesce((select jsonb_agg(jsonb_build_object('name',v.name,'from',v.from_date,
   'cells',v.cells) order by v.from_date) from public.timetable_versions v where v.owner_id=uid),'[]'::jsonb),
  'times',coalesce((select times from public.school_period_times where school_id=school),'["07h30-08h05","08h10-08h45","08h50-09h25","09h30-10h05","13h30-14h05","14h10-14h45","14h50-15h25","15h30-16h05"]'::jsonb),
  'assume',false);
end$$;

create function public.teacher_stats_headcount(p_token_hash text,p_month text)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare actor jsonb;uid uuid;begin
 actor:=public.auth_session(p_token_hash);if actor is null then raise exception 'UNAUTHENTICATED';end if;
 if actor->>'kind'<>'teacher' or (actor->>'mustChangePassword')::boolean then raise exception 'FORBIDDEN';end if;
 if p_month !~ '^\d{4}-\d{2}$' then raise exception 'INVALID_INPUT';end if;
 uid:=(actor->>'id')::uuid;
 return jsonb_build_object(
  'month',p_month,
  'classes',coalesce((select jsonb_agg(jsonb_build_object('id',c.id,'name',c.name,
   'students',coalesce((select jsonb_agg(jsonb_build_object('periods',coalesce((
    select jsonb_agg(jsonb_build_object('from',e.from_date,'off',e.off_date) order by e.from_date nulls first)
    from public.enrollment_periods e where e.student_id=s.id),'[]'::jsonb))) from public.students s where s.class_id=c.id),'[]'::jsonb)))
   from public.classes c where c.teacher_id=uid),'[]'::jsonb),
  'notes',coalesce((select jsonb_object_agg(n.class_id::text,n.note)
   from public.headcount_notes n join public.classes c on c.id=n.class_id
   where c.teacher_id=uid and n.month=p_month),'{}'::jsonb));
end$$;

create function public.teacher_stats_headcount_note(p_token_hash text,p_class_id uuid,p_month text,p_note text)
returns jsonb language plpgsql security definer set search_path='' as $$
begin
 perform public.teacher_can_manage_class(p_token_hash,p_class_id);
 if p_month !~ '^\d{4}-\d{2}$' then raise exception 'INVALID_INPUT';end if;
 if p_note is null or char_length(p_note)>1000 then raise exception 'INVALID_INPUT';end if;
 if btrim(p_note)='' then
  delete from public.headcount_notes where class_id=p_class_id and month=p_month;
 else
  insert into public.headcount_notes(class_id,month,note) values(p_class_id,p_month,btrim(p_note))
  on conflict(class_id,month) do update set note=excluded.note;
 end if;
 return jsonb_build_object('ok',true);
end$$;

revoke all on function public.teacher_stats_teaching(text,text),public.teacher_stats_headcount(text,text),public.teacher_stats_headcount_note(text,uuid,text,text) from public,anon,authenticated;
grant execute on function public.teacher_stats_teaching(text,text),public.teacher_stats_headcount(text,text),public.teacher_stats_headcount_note(text,uuid,text,text) to service_role;
