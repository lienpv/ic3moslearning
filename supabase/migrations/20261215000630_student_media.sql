-- Session- and version-bound student media authorization. Provider URLs never reach persistence.
create function public.student_media_allowed(p_token_hash text,p_version_id uuid,p_path text)
returns boolean language plpgsql stable security definer set search_path='' as $$
declare actor jsonb;begin
 actor:=public.student_actor(p_token_hash);
 return public.teacher_media_path_exists(p_path) and exists(
  select 1 from public.attempts a join public.topic_versions v on v.id=a.version_id
  where a.student_id=(actor->>'id')::uuid and a.class_id=(actor->>'classId')::uuid and a.version_id=p_version_id
   and a.day=(clock_timestamp() at time zone 'Asia/Ho_Chi_Minh')::date
   and ((a.status='active' and a.expires_at>clock_timestamp()) or (a.status='done' and exists(
    select 1 from public.submissions s where s.attempt_id=a.id and s.student_id=a.student_id and s.class_id=a.class_id and s.version_id=a.version_id and s.day=a.day
   )))
   and exists(select 1 from jsonb_array_elements(coalesce(v.question_snapshot->'questions','[]'::jsonb)) q
    where q->>'image'=p_path or exists(select 1 from jsonb_array_elements(coalesce(q->'options','[]'::jsonb)) o where o->>'image'=p_path))
 );
end$$;
revoke all on function public.student_media_allowed(text,uuid,text) from public,anon,authenticated;
grant execute on function public.student_media_allowed(text,uuid,text) to service_role;
