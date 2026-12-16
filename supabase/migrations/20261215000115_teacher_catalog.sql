-- A single private read supplies the teacher's feature pages; no credential material.
create function public.teacher_catalog(p_token_hash text) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare a jsonb;uid uuid;begin
 a:=public.auth_session(p_token_hash);if a is null then raise exception 'UNAUTHENTICATED';end if;
 if a->>'kind'<>'teacher' or (a->>'mustChangePassword')::boolean then raise exception 'FORBIDDEN';end if;
 uid:=(a->>'id')::uuid;
 return jsonb_build_object(
 'classes',coalesce((select jsonb_agg(jsonb_build_object('id',c.id,'name',c.name,'grade',c.khoi,'note',c.note,'locked',c.locked,'students',(select count(*) from public.students where class_id=c.id)) order by c.name) from public.classes c where c.teacher_id=uid),'[]'::jsonb),
 'students',coalesce((select jsonb_agg(jsonb_build_object('id',s.id,'classId',s.class_id,'externalId',s.external_id,'fullName',s.full_name,'note',s.note) order by c.name,s.full_name) from public.students s join public.classes c on c.id=s.class_id where c.teacher_id=uid),'[]'::jsonb),
 'topics',coalesce((select jsonb_agg(jsonb_build_object('id',t.id,'externalId',t.external_id,'grade',t.khoi,'subject',t.chude,'title',t.test,'kind',t.kind,'formId',t.legacy_form_id,'ready',t.ready,'questions',(select count(*) from public.questions where topic_id=t.id)) order by t.khoi,t.chude,t.test) from public.topics t where t.kind='shared' or t.owner_id=uid),'[]'::jsonb));
end$$;
revoke all on function public.teacher_catalog(text) from public,anon,authenticated;
grant execute on function public.teacher_catalog(text) to service_role;
