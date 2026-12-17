-- Source reads and commits remain service-only; learner APIs never access import previews/keys.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('ic3-quiz-media','ic3-quiz-media',false,5242880,array['image/png','image/jpeg','image/webp','image/gif']) on conflict(id) do nothing;

create function public.teacher_forms_context(p_token_hash text,p_topic_id text default null) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare a jsonb;u public.users;s public.topics;t public.topics;target text;copied boolean;etag text;
begin
 a:=public.auth_session(p_token_hash);if a is null then raise exception 'UNAUTHENTICATED';end if;
 if a->>'kind'<>'teacher' or (a->>'mustChangePassword')::boolean then raise exception 'FORBIDDEN';end if;
 select * into u from public.users where id=(a->>'id')::uuid;
 if p_topic_id is null then return jsonb_build_object('actorId',u.id);end if;
 select * into s from public.topics where id=p_topic_id;
 if s.id is null then raise exception 'NOT_FOUND';end if;
 if s.kind='teacher' and s.owner_id<>u.id then raise exception 'FORBIDDEN';end if;
 if s.legacy_form_id is null then raise exception 'INVALID_INPUT';end if;
 copied:=s.kind='shared' and u.role<>'admin';
 if copied then
  select * into t from public.topics where owner_id=u.id and kind='teacher' and legacy_form_id=s.legacy_form_id order by id limit 1;
  target:=coalesce(t.id,'FORM-'||md5(u.id::text||':'||s.legacy_form_id));
 else t:=s;target:=s.id;end if;
 etag:=md5(jsonb_build_object('source',to_jsonb(s),'target',to_jsonb(t),'questions',coalesce((select jsonb_agg(to_jsonb(q) order by position) from public.questions q where topic_id=target),'[]'::jsonb))::text);
 return jsonb_build_object('actorId',u.id,'sourceTopicId',s.id,'formId',s.legacy_form_id,'title',s.test,'targetId',target,'copied',copied,'etag',etag);
end$$;

create function public.teacher_forms_commit(p_token_hash text,p_preview_id uuid,p_preview_hash text,p_source_topic text,p_expected_etag text,p_data jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare ctx jsonb;a jsonb;u public.users;s public.topics;t public.topics;receipt jsonb;result jsonb;q jsonb;idx integer:=0;target text;
begin
 -- Shared->private and private->private imports use one Form lock BEFORE all topic rows.
 ctx:=public.teacher_forms_context(p_token_hash,p_source_topic);target:=ctx->>'targetId';
 perform pg_advisory_xact_lock(hashtextextended('forms-form:'||(ctx->>'formId'),0));
 perform 1 from public.topics where id in(p_source_topic,target) order by id for update;
 a:=public.auth_session(p_token_hash);if a is null then raise exception 'UNAUTHENTICATED';end if;
 select * into u from public.users where id=(a->>'id')::uuid for share;
 perform 1 from public.app_sessions where token_hash=p_token_hash for share;
 ctx:=public.teacher_forms_context(p_token_hash,p_source_topic);
 if ctx->>'targetId'<>target then raise exception 'CONFLICT';end if;
 select payload into receipt from public.legacy_records where school_id=u.school_id and collection='forms_imports' and source_key=p_preview_id::text;
 if found then
  if receipt->>'actorId'<>u.id::text or receipt->>'previewHash'<>p_preview_hash then raise exception 'CONFLICT';end if;
  return receipt->'result';
 end if;
 if ctx->>'etag'<>p_expected_etag or ctx->>'formId' is distinct from p_data->>'formId' then raise exception 'CONFLICT';end if;
 if jsonb_typeof(p_data->'questions')<>'array' or jsonb_array_length(p_data->'questions') not between 1 and 500 or (p_data->>'rawTotal')::numeric<=0 then raise exception 'INVALID_INPUT';end if;
 select * into s from public.topics where id=p_source_topic;
 select * into t from public.topics where id=target;
 if t.id is null then
  insert into public.topics(id,khoi,chude,test,kind,owner_id,legacy_form_id,raw_total,ready)
   values(target,s.khoi,s.chude,s.test,'teacher',u.id,s.legacy_form_id,(p_data->>'rawTotal')::numeric,false);
 elsif t.kind='teacher' and t.owner_id<>u.id then raise exception 'FORBIDDEN';
 end if;
 delete from public.questions where topic_id=target;
 for q in select value from jsonb_array_elements(p_data->'questions') loop
  insert into public.questions(topic_id,position,legacy_id,qtype,body,options,rows,answer,points,image,required)
   values(target,idx,q->>'legacyId',q->>'qtype',q->>'body',q->'options',nullif(q->'rows','null'::jsonb),q->'answer',(q->>'points')::numeric,q->>'image',(q->>'required')::boolean);idx:=idx+1;
 end loop;
 update public.topics set raw_total=(p_data->>'rawTotal')::numeric,ready=false where id=target;
 result:=jsonb_build_object('topicId',target,'questions',idx,'copied',(ctx->>'copied')::boolean,'ready',false);
 insert into public.legacy_records(school_id,collection,source_key,payload) values(u.school_id,'forms_imports',p_preview_id::text,jsonb_build_object('actorId',u.id,'previewHash',p_preview_hash,'result',result,'sourceTopicId',p_source_topic,'source',p_data));
 insert into public.resource_revisions(school_id,resource_key) values(u.school_id,'topics') on conflict(school_id,resource_key) do update set revision=public.resource_revisions.revision+1;
 return result;
end$$;
revoke all on function public.teacher_forms_context(text,text),public.teacher_forms_commit(text,uuid,text,text,text,jsonb) from public,anon,authenticated;
grant execute on function public.teacher_forms_context(text,text),public.teacher_forms_commit(text,uuid,text,text,text,jsonb) to service_role;
