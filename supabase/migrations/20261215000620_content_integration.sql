-- Idempotent editor mutations and optimistic group rename.
create or replace function public.teacher_question_create(p_token_hash text,p_topic_id text,p_expected_version bigint,p_request_id uuid,p_fingerprint text,p_input jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare a jsonb;uid uuid;t public.topics;q public.questions;v_points numeric;result jsonb;r public.teacher_content_receipts;begin
 a:=public.teacher_content_actor(p_token_hash);uid:=(a->>'id')::uuid;
 if p_request_id is null or p_fingerprint !~ '^[a-f0-9]{64}$' then raise exception 'INVALID_INPUT';end if;
 perform pg_advisory_xact_lock(hashtextextended('content:'||uid::text,0));
 select * into r from public.teacher_content_receipts where teacher_id=uid and request_id=p_request_id for update;
 if found then if r.fingerprint<>p_fingerprint then raise exception 'CONFLICT';end if;return r.result;end if;
 select * into t from public.topics where id=p_topic_id for update;
 if not found then raise exception 'NOT_FOUND';end if;
 if t.kind<>'teacher' or t.owner_id<>uid then raise exception 'FORBIDDEN';end if;
 if p_expected_version is null or t.content_version<>p_expected_version then raise exception 'CONFLICT';end if;
 if not public.teacher_question_valid(p_input) then raise exception 'INVALID_INPUT';end if;
 if p_input->>'qtype'='grid' then select sum((value->>'points')::numeric) into v_points from jsonb_array_elements(p_input->'rows');
 else v_points:=(p_input->>'points')::numeric;end if;
 insert into public.questions(topic_id,position,qtype,body,options,"rows",answer,points,image,required,updated_at)
 select t.id,coalesce(max(position)+1,0),p_input->>'qtype',p_input->>'body',p_input->'options',
  case when p_input->>'qtype'='grid' then p_input->'rows' else null end,
  case when p_input->>'qtype'='grid' then '[]'::jsonb else p_input->'answer' end,
  v_points,nullif(p_input->>'image',''),coalesce((p_input->>'required')::boolean,true),clock_timestamp()
 from public.questions where topic_id=t.id returning * into q;
 update public.topics set raw_total=raw_total+v_points,ready=false,content_version=content_version+1 where id=t.id;
 result:=jsonb_build_object('id',q.id,'version',t.content_version+1);
 insert into public.teacher_content_receipts(teacher_id,request_id,fingerprint,result)values(uid,p_request_id,p_fingerprint,result);
 return result;
end$$;
create or replace function public.teacher_question_delete(p_token_hash text,p_question_id uuid,p_expected_version bigint)
returns jsonb language plpgsql security definer set search_path='' as $$
declare a jsonb;uid uuid;v_topic_id text;t public.topics;begin
 a:=public.teacher_content_actor(p_token_hash);uid:=(a->>'id')::uuid;
 select q.topic_id into v_topic_id from public.questions q where q.id=p_question_id;
 if not found then raise exception 'NOT_FOUND';end if;
 select * into t from public.topics where id=v_topic_id for update;
 if t.kind<>'teacher' or t.owner_id<>uid then raise exception 'FORBIDDEN';end if;
 if p_expected_version is null or t.content_version<>p_expected_version then raise exception 'CONFLICT';end if;
 delete from public.questions where id=p_question_id;
 update public.topics set raw_total=coalesce((select sum(points) from public.questions where topic_id=t.id),0),
  ready=false,content_version=content_version+1 where id=t.id;
 return jsonb_build_object('version',t.content_version+1);
end$$;
create or replace function public.teacher_topic_usage(p_token_hash text,p_topic_id text)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare a jsonb;uid uuid;t public.topics;begin
 a:=public.teacher_content_actor(p_token_hash);uid:=(a->>'id')::uuid;
 select * into t from public.topics where id=p_topic_id;
 if not found then raise exception 'NOT_FOUND';end if;
 if t.kind='teacher' and t.owner_id<>uid then raise exception 'FORBIDDEN';end if;
 return jsonb_build_object(
  'assignments',(select count(*) from public.assignments x join public.classes c on c.id=x.class_id where c.teacher_id=uid and exists(
   select 1 from jsonb_array_elements(x.items) i where i->>'topicId'=t.id)),
  'submissions',(select count(*) from public.submissions s join public.classes c on c.id=s.class_id where c.teacher_id=uid and s.topic_id=t.id)
 );
end$$;

create function public.teacher_content_mutation(p_token_hash text,p_request_id uuid,p_fingerprint text,p_action text,p_input jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare a jsonb;uid uuid;r public.teacher_content_receipts;result jsonb;actual jsonb;
begin
 a:=public.teacher_content_actor(p_token_hash);uid:=(a->>'id')::uuid;
 if p_request_id is null or p_fingerprint is null or p_fingerprint !~ '^[a-f0-9]{64}$' or jsonb_typeof(p_input) is distinct from 'object' then raise exception 'INVALID_INPUT';end if;
 perform pg_advisory_xact_lock(hashtextextended('content:'||uid::text,0));
 select * into r from public.teacher_content_receipts where teacher_id=uid and request_id=p_request_id for update;
 if found then if r.fingerprint<>p_fingerprint then raise exception 'CONFLICT';end if;return r.result;end if;
 case p_action
 when 'question-update' then result:=public.teacher_question_update(p_token_hash,(p_input->>'id')::uuid,(p_input->>'version')::bigint,p_input->'question');
 when 'question-delete' then result:=public.teacher_question_delete(p_token_hash,(p_input->>'id')::uuid,(p_input->>'version')::bigint);
 when 'question-order' then result:=public.teacher_questions_order(p_token_hash,p_input->>'id',(p_input->>'version')::bigint,p_input->'ids');
 when 'topic-update' then result:=public.teacher_topic_update(p_token_hash,p_input->>'id',(p_input->>'version')::bigint,p_input->'changes');
 when 'topic-delete' then perform public.teacher_topic_delete(p_token_hash,p_input->>'id',(p_input->>'version')::bigint);result:='{}'::jsonb;
 when 'subject-rename' then
  if jsonb_typeof(p_input->'expectedVersions') is distinct from 'object' then raise exception 'INVALID_INPUT';end if;
  perform t.id from public.topics t where t.kind='teacher' and t.owner_id=uid and t.khoi=(p_input->>'khoi')::smallint and t.chude=p_input->>'from' order by t.id for update;
  select jsonb_object_agg(t.id,to_jsonb(t.content_version)) into actual from public.topics t where t.kind='teacher' and t.owner_id=uid and t.khoi=(p_input->>'khoi')::smallint and t.chude=p_input->>'from';
  if actual is null or actual is distinct from p_input->'expectedVersions' then raise exception 'CONFLICT';end if;
  result:=public.teacher_topics_rename_subject(p_token_hash,(p_input->>'khoi')::smallint,p_input->>'from',p_input->>'to');
 else raise exception 'INVALID_INPUT';end case;
 insert into public.teacher_content_receipts(teacher_id,request_id,fingerprint,result)values(uid,p_request_id,p_fingerprint,result);
 return result;
end$$;
revoke all on function public.teacher_content_mutation(text,uuid,text,text,jsonb) from public,anon,authenticated;
grant execute on function public.teacher_content_mutation(text,uuid,text,text,jsonb) to service_role;

-- Metadata imports also invalidate editor preconditions. Explicit version changes are preserved.
create function public.teacher_topic_invalidate_version() returns trigger language plpgsql set search_path='' as $$
begin
 if new.content_version=old.content_version and row(new.khoi,new.chude,new.test,new.legacy_form_id,new.raw_total,new.ready) is distinct from row(old.khoi,old.chude,old.test,old.legacy_form_id,old.raw_total,old.ready) then new.content_version:=old.content_version+1;end if;
 return new;
end$$;
create trigger teacher_topic_invalidate_version before update on public.topics for each row execute function public.teacher_topic_invalidate_version();
revoke all on function public.teacher_topic_invalidate_version() from public,anon,authenticated;
create or replace function public.teacher_forms_commit(p_token_hash text,p_preview_id uuid,p_preview_hash text,p_source_topic text,p_expected_etag text,p_data jsonb) returns jsonb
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
 update public.topics set raw_total=(p_data->>'rawTotal')::numeric,ready=false,content_version=content_version+1 where id=target;
 result:=jsonb_build_object('topicId',target,'questions',idx,'copied',(ctx->>'copied')::boolean,'ready',false);
 insert into public.legacy_records(school_id,collection,source_key,payload) values(u.school_id,'forms_imports',p_preview_id::text,jsonb_build_object('actorId',u.id,'previewHash',p_preview_hash,'result',result,'sourceTopicId',p_source_topic,'source',p_data));
 insert into public.resource_revisions(school_id,resource_key) values(u.school_id,'topics') on conflict(school_id,resource_key) do update set revision=public.resource_revisions.revision+1;
 return result;
end$$;
