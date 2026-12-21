create sequence public.topic_seq;
alter table public.topics add column content_version bigint not null default 1 check(content_version>0);
alter table public.questions add column updated_at timestamptz not null default now();

create table public.teacher_content_receipts(
 teacher_id uuid not null references public.users on delete cascade,
 request_id uuid not null,
 fingerprint text not null check(fingerprint~'^[a-f0-9]{64}$'),
 result jsonb not null,
 created_at timestamptz not null default now(),
 primary key(teacher_id,request_id)
);
alter table public.teacher_content_receipts enable row level security;
revoke all on public.teacher_content_receipts from public,anon,authenticated;
grant all on public.teacher_content_receipts to service_role;
revoke all on sequence public.topic_seq from public,anon,authenticated;
grant usage,select on sequence public.topic_seq to service_role;

create function public.teacher_content_actor(p_token_hash text)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare a jsonb;begin
 a:=public.auth_session(p_token_hash);
 if a is null then raise exception 'UNAUTHENTICATED';end if;
 if a->>'kind'<>'teacher' or coalesce((a->>'mustChangePassword')::boolean,true) then raise exception 'FORBIDDEN';end if;
 return a;
end$$;

create function public.teacher_topics_get(p_token_hash text,p_khoi smallint)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare a jsonb;uid uuid;result jsonb;begin
 a:=public.teacher_content_actor(p_token_hash);uid:=(a->>'id')::uuid;
 if p_khoi not between 3 and 5 then raise exception 'INVALID_INPUT';end if;
 select coalesce(jsonb_agg(jsonb_build_object(
  'id',t.id,'grade',t.khoi,'subject',t.chude,'title',t.test,'kind',t.kind,
  'questions',(select count(*) from public.questions q where q.topic_id=t.id),
  'ready',t.ready,'version',t.content_version
 )order by t.chude,t.test,t.kind,t.id),'[]'::jsonb) into result
 from public.topics t where t.khoi=p_khoi and (t.kind='shared' or t.owner_id=uid);
 return result;
end$$;

create function public.teacher_topic_create(p_token_hash text,p_request_id uuid,p_fingerprint text,p_khoi smallint,p_chude text,p_test text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare a jsonb;uid uuid;r public.teacher_content_receipts;new_id text;result jsonb;begin
 a:=public.teacher_content_actor(p_token_hash);uid:=(a->>'id')::uuid;
 if p_request_id is null or p_fingerprint !~ '^[a-f0-9]{64}$' or p_khoi not between 3 and 5
  or p_chude is null or char_length(btrim(p_chude)) not between 1 and 120
  or p_test is null or char_length(btrim(p_test)) not between 1 and 160 then raise exception 'INVALID_INPUT';end if;
 perform pg_advisory_xact_lock(hashtextextended('content:'||uid::text,0));
 select * into r from public.teacher_content_receipts where teacher_id=uid and request_id=p_request_id for update;
 if found then if r.fingerprint<>p_fingerprint then raise exception 'CONFLICT';end if;return r.result;end if;
 loop new_id:='gv'||nextval('public.topic_seq');exit when not exists(select 1 from public.topics where id=new_id);end loop;
 insert into public.topics(id,khoi,chude,test,kind,owner_id,raw_total,ready,content_version)
 values(new_id,p_khoi,btrim(p_chude),btrim(p_test),'teacher',uid,0,false,1);
 result:=jsonb_build_object('id',new_id,'version',1,'questions',0);
 insert into public.teacher_content_receipts(teacher_id,request_id,fingerprint,result)values(uid,p_request_id,p_fingerprint,result);
 return result;
end$$;

create function public.teacher_topic_update(p_token_hash text,p_topic_id text,p_expected_version bigint,p_changes jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare a jsonb;uid uuid;t public.topics;begin
 a:=public.teacher_content_actor(p_token_hash);uid:=(a->>'id')::uuid;
 if jsonb_typeof(p_changes) is distinct from 'object' or not(p_changes?'chude' or p_changes?'test') then raise exception 'INVALID_INPUT';end if;
 if p_changes?'chude' and (jsonb_typeof(p_changes->'chude') is distinct from 'string' or char_length(btrim(p_changes->>'chude')) not between 1 and 120) then raise exception 'INVALID_INPUT';end if;
 if p_changes?'test' and (jsonb_typeof(p_changes->'test') is distinct from 'string' or char_length(btrim(p_changes->>'test')) not between 1 and 160) then raise exception 'INVALID_INPUT';end if;
 select * into t from public.topics where id=p_topic_id for update;
 if not found then raise exception 'NOT_FOUND';end if;
 if t.kind<>'teacher' or t.owner_id<>uid then raise exception 'FORBIDDEN';end if;
 if p_expected_version is null or t.content_version<>p_expected_version then raise exception 'CONFLICT';end if;
 update public.topics set chude=coalesce(nullif(btrim(p_changes->>'chude'),''),chude),
  test=coalesce(nullif(btrim(p_changes->>'test'),''),test),content_version=content_version+1 where id=t.id;
 return jsonb_build_object('version',t.content_version+1);
end$$;

create function public.teacher_topics_rename_subject(p_token_hash text,p_khoi smallint,p_from text,p_to text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare a jsonb;uid uuid;changed integer;begin
 a:=public.teacher_content_actor(p_token_hash);uid:=(a->>'id')::uuid;
 if p_khoi not between 3 and 5 or p_from is null or p_to is null
  or char_length(btrim(p_from)) not between 1 and 120 or char_length(btrim(p_to)) not between 1 and 120
  or btrim(p_from)=btrim(p_to) then raise exception 'INVALID_INPUT';end if;
 update public.topics set chude=btrim(p_to),content_version=content_version+1
 where kind='teacher' and owner_id=uid and khoi=p_khoi and chude=btrim(p_from);
 get diagnostics changed=row_count;
 if changed=0 then raise exception 'NOT_FOUND';end if;
 return jsonb_build_object('changed',changed);
end$$;

create function public.teacher_topic_usage(p_token_hash text,p_topic_id text)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare a jsonb;uid uuid;t public.topics;begin
 a:=public.teacher_content_actor(p_token_hash);uid:=(a->>'id')::uuid;
 select * into t from public.topics where id=p_topic_id;
 if not found then raise exception 'NOT_FOUND';end if;
 if t.kind='teacher' and t.owner_id<>uid then raise exception 'FORBIDDEN';end if;
 return jsonb_build_object(
  'assignments',(select count(*) from public.assignments x where exists(
   select 1 from jsonb_array_elements(x.items) i where i->>'topicId'=t.id)),
  'submissions',(select count(*) from public.submissions s where s.topic_id=t.id)
 );
end$$;

create function public.teacher_topic_copy(p_token_hash text,p_request_id uuid,p_fingerprint text,p_topic_id text,p_chude text,p_test text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare a jsonb;uid uuid;source public.topics;r public.teacher_content_receipts;new_id text;result jsonb;question_count integer;begin
 a:=public.teacher_content_actor(p_token_hash);uid:=(a->>'id')::uuid;
 if p_request_id is null or p_fingerprint !~ '^[a-f0-9]{64}$' then raise exception 'INVALID_INPUT';end if;
 perform pg_advisory_xact_lock(hashtextextended('content:'||uid::text,0));
 select * into r from public.teacher_content_receipts where teacher_id=uid and request_id=p_request_id for update;
 if found then if r.fingerprint<>p_fingerprint then raise exception 'CONFLICT';end if;return r.result;end if;
 select * into source from public.topics where id=p_topic_id for share;
 if not found then raise exception 'NOT_FOUND';end if;
 if source.kind not in('shared','teacher') or (source.kind='teacher' and source.owner_id<>uid) then raise exception 'FORBIDDEN';end if;
 if p_chude is not null and char_length(btrim(p_chude)) not between 1 and 120 then raise exception 'INVALID_INPUT';end if;
 if p_test is not null and char_length(btrim(p_test)) not between 1 and 160 then raise exception 'INVALID_INPUT';end if;
 loop new_id:='gv'||nextval('public.topic_seq');exit when not exists(select 1 from public.topics where id=new_id);end loop;
 insert into public.topics(id,khoi,chude,test,kind,owner_id,raw_total,ready,content_version)
 values(new_id,source.khoi,coalesce(nullif(btrim(p_chude),''),source.chude),coalesce(nullif(btrim(p_test),''),source.test),'teacher',uid,source.raw_total,false,1);
 insert into public.questions(topic_id,position,legacy_id,qtype,body,options,rows,answer,points,image,required)
 select new_id,position,legacy_id,qtype,body,options,"rows",answer,points,image,required
 from public.questions where topic_id=source.id order by position;
 select count(*) into question_count from public.questions where topic_id=new_id;
 update public.topics set raw_total=coalesce((select sum(points) from public.questions where topic_id=new_id),0) where id=new_id;
 result:=jsonb_build_object('id',new_id,'version',1,'questions',question_count);
 insert into public.teacher_content_receipts(teacher_id,request_id,fingerprint,result)values(uid,p_request_id,p_fingerprint,result);
 return result;
end$$;

create function public.teacher_topic_delete(p_token_hash text,p_topic_id text,p_expected_version bigint)
returns jsonb language plpgsql security definer set search_path='' as $$
declare a jsonb;uid uuid;t public.topics;x public.assignments;items jsonb;remaining jsonb;begin
 a:=public.teacher_content_actor(p_token_hash);uid:=(a->>'id')::uuid;
 select * into t from public.topics where id=p_topic_id for update;
 if not found then raise exception 'NOT_FOUND';end if;
 if t.kind<>'teacher' or t.owner_id<>uid then raise exception 'FORBIDDEN';end if;
 if p_expected_version is null or t.content_version<>p_expected_version then raise exception 'CONFLICT';end if;
 if exists(select 1 from public.submissions where topic_id=t.id)
  or exists(select 1 from public.attempts where topic_id=t.id)
  or exists(select 1 from public.topic_versions where topic_id=t.id) then raise exception 'CONFLICT';end if;
 for x in select assignment.* from public.assignments assignment where exists(
   select 1 from jsonb_array_elements(assignment.items) i where i->>'topicId'=t.id
  ) for update
 loop
  select coalesce(jsonb_agg(i order by ordinality),'[]'::jsonb) into remaining
  from jsonb_array_elements(x.items) with ordinality e(i,ordinality) where i->>'topicId'<>t.id;
  if jsonb_array_length(remaining)=0 then
   if exists(select 1 from public.task_reports where class_id=x.class_id and day=x.day and task_no=x.task_no) then raise exception 'CONFLICT';end if;
   delete from public.assignments where id=x.id;
  else update public.assignments set items=remaining where id=x.id;
  end if;
 end loop;
 delete from public.topics where id=t.id;
 return jsonb_build_object('ok',true);
end$$;

create function public.teacher_topic_questions_get(p_token_hash text,p_topic_id text)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare a jsonb;uid uuid;t public.topics;questions jsonb;begin
 a:=public.teacher_content_actor(p_token_hash);uid:=(a->>'id')::uuid;
 select * into t from public.topics where id=p_topic_id;
 if not found then raise exception 'NOT_FOUND';end if;
 if t.kind='teacher' and t.owner_id<>uid then raise exception 'FORBIDDEN';end if;
 select coalesce(jsonb_agg(jsonb_build_object(
  'id',q.id,'topicId',q.topic_id,'position',q.position,'qtype',q.qtype,'body',q.body,
  'options',q.options,'rows',q."rows",'answer',q.answer,'points',q.points,'image',q.image,
  'required',q.required,'updatedAt',q.updated_at
 )order by q.position),'[]'::jsonb) into questions from public.questions q where q.topic_id=t.id;
 return jsonb_build_object('version',t.content_version,'questions',questions);
end$$;

create function public.teacher_question_valid(p_input jsonb)
returns boolean language plpgsql immutable set search_path='' as $$
declare o jsonb;r jsonb;answer jsonb;row_points numeric:=0;options_count integer;answers_count integer;
begin
 if jsonb_typeof(p_input) is distinct from 'object'
  or p_input->>'qtype' is null or p_input->>'qtype' not in('mc','cb','grid')
  or jsonb_typeof(p_input->'body') is distinct from 'string'
  or char_length(btrim(p_input->>'body')) not between 1 and 4000
  or (p_input?'required' and jsonb_typeof(p_input->'required') is distinct from 'boolean')
  or jsonb_typeof(p_input->'options') is distinct from 'array' then return false;end if;
 options_count:=jsonb_array_length(p_input->'options');
 if options_count not between 2 and 8 then return false;end if;
 for o in select value from jsonb_array_elements(p_input->'options') loop
  if jsonb_typeof(o->'text') is distinct from 'string' or char_length(btrim(o->>'text')) not between 1 and 1000 then return false;end if;
 end loop;
 if p_input->>'qtype'='grid' then
  if jsonb_typeof(p_input->'rows') is distinct from 'array' or jsonb_array_length(p_input->'rows') not between 1 and 100
   or (p_input?'answer' and (jsonb_typeof(p_input->'answer') is distinct from 'array' or jsonb_array_length(p_input->'answer')<>0)) then return false;end if;
  for r in select value from jsonb_array_elements(p_input->'rows') loop
   if jsonb_typeof(r->'text') is distinct from 'string' or char_length(btrim(r->>'text')) not between 1 and 1000
    or jsonb_typeof(r->'correct') is distinct from 'string'
    or (select count(*) from jsonb_array_elements(p_input->'options') x where x->>'text'=r->>'correct')<>1
    or jsonb_typeof(r->'points') is distinct from 'number' or (r->>'points')::numeric<=0
    or (r->>'points')::numeric>1000000 then return false;end if;
   row_points:=row_points+(r->>'points')::numeric;
  end loop;
  return not(p_input?'points') or (jsonb_typeof(p_input->'points')='number' and (p_input->>'points')::numeric=row_points);
 end if;
 if p_input?'rows' and jsonb_typeof(p_input->'rows') is distinct from 'null' then return false;end if;
 if jsonb_typeof(p_input->'points') is distinct from 'number' or (p_input->>'points')::numeric<=0
  or (p_input->>'points')::numeric>1000000 or jsonb_typeof(p_input->'answer') is distinct from 'array'
  or jsonb_array_length(p_input->'answer')<1
  or (p_input->>'qtype'='mc' and jsonb_array_length(p_input->'answer')<>1) then return false;end if;
 answers_count:=jsonb_array_length(p_input->'answer');
 if (select count(distinct value) from jsonb_array_elements(p_input->'answer'))<>answers_count then return false;end if;
 for answer in select value from jsonb_array_elements(p_input->'answer') loop
  if jsonb_typeof(answer)<>'number' or answer::text !~ '^[0-9]+$' or (answer::text)::numeric>=options_count then return false;end if;
 end loop;
 return true;
end$$;

create function public.teacher_question_create(p_token_hash text,p_topic_id text,p_expected_version bigint,p_request_id uuid,p_fingerprint text,p_input jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare a jsonb;uid uuid;t public.topics;q public.questions;v_points numeric;result jsonb;r public.teacher_content_receipts;begin
 a:=public.teacher_content_actor(p_token_hash);uid:=(a->>'id')::uuid;
 if p_request_id is null or p_fingerprint !~ '^[a-f0-9]{64}$' then raise exception 'INVALID_INPUT';end if;
 perform pg_advisory_xact_lock(hashtextextended('question:'||uid::text||':'||p_request_id::text,0));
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

create function public.teacher_question_update(p_token_hash text,p_question_id uuid,p_expected_version bigint,p_input jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare a jsonb;uid uuid;v_topic_id text;t public.topics;q public.questions;v_points numeric;keep_required boolean;begin
 a:=public.teacher_content_actor(p_token_hash);uid:=(a->>'id')::uuid;
 select question.topic_id into v_topic_id from public.questions question where question.id=p_question_id;
 if not found then raise exception 'NOT_FOUND';end if;
 select * into t from public.topics where id=v_topic_id for update;
 if t.kind<>'teacher' or t.owner_id<>uid then raise exception 'FORBIDDEN';end if;
 if p_expected_version is null or t.content_version<>p_expected_version then raise exception 'CONFLICT';end if;
 select * into q from public.questions where id=p_question_id for update;
 if not found then raise exception 'NOT_FOUND';end if;
 if not public.teacher_question_valid(p_input) then raise exception 'INVALID_INPUT';end if;
 keep_required:=coalesce((p_input->>'required')::boolean,q.required);
 if p_input->>'qtype'='grid' then select sum((value->>'points')::numeric) into v_points from jsonb_array_elements(p_input->'rows');
 else v_points:=(p_input->>'points')::numeric;end if;
 update public.questions set qtype=p_input->>'qtype',body=p_input->>'body',options=p_input->'options',
  "rows"=case when p_input->>'qtype'='grid' then p_input->'rows' else null end,
  answer=case when p_input->>'qtype'='grid' then '[]'::jsonb else p_input->'answer' end,
  points=v_points,image=case when p_input?'image' then nullif(p_input->>'image','') else q.image end,
  required=keep_required,updated_at=clock_timestamp()
 where id=q.id;
 update public.topics set raw_total=coalesce((select sum(points) from public.questions where topic_id=t.id),0),
  ready=false,content_version=content_version+1 where id=t.id;
 return jsonb_build_object('version',t.content_version+1);
end$$;

create function public.teacher_question_delete(p_token_hash text,p_question_id uuid,p_expected_version bigint)
returns jsonb language plpgsql security definer set search_path='' as $$
declare a jsonb;uid uuid;topic_id text;t public.topics;begin
 a:=public.teacher_content_actor(p_token_hash);uid:=(a->>'id')::uuid;
 select q.topic_id into topic_id from public.questions q where q.id=p_question_id;
 if not found then raise exception 'NOT_FOUND';end if;
 select * into t from public.topics where id=topic_id for update;
 if t.kind<>'teacher' or t.owner_id<>uid then raise exception 'FORBIDDEN';end if;
 if p_expected_version is null or t.content_version<>p_expected_version then raise exception 'CONFLICT';end if;
 delete from public.questions where id=p_question_id;
 update public.topics set raw_total=coalesce((select sum(points) from public.questions where topic_id=t.id),0),
  ready=false,content_version=content_version+1 where id=t.id;
 return jsonb_build_object('version',t.content_version+1);
end$$;

create function public.teacher_questions_order(p_token_hash text,p_topic_id text,p_expected_version bigint,p_ids jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare a jsonb;uid uuid;t public.topics;current_ids uuid[];requested uuid[];item jsonb;v_position integer:=0;begin
 a:=public.teacher_content_actor(p_token_hash);uid:=(a->>'id')::uuid;
 select * into t from public.topics where id=p_topic_id for update;
 if not found then raise exception 'NOT_FOUND';end if;
 if t.kind<>'teacher' or t.owner_id<>uid then raise exception 'FORBIDDEN';end if;
 if p_expected_version is null or t.content_version<>p_expected_version then raise exception 'CONFLICT';end if;
 if jsonb_typeof(p_ids) is distinct from 'array' then raise exception 'INVALID_INPUT';end if;
 for item in select value from jsonb_array_elements(p_ids) loop
  if jsonb_typeof(item) is distinct from 'string' or item#>>'{}' !~* '^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$' then raise exception 'INVALID_INPUT';end if;
 end loop;
 select coalesce(array_agg(id order by id),'{}'::uuid[]) into current_ids from public.questions where topic_id=t.id;
 select coalesce(array_agg((value#>>'{}')::uuid order by (value#>>'{}')::uuid),'{}'::uuid[]) into requested from jsonb_array_elements(p_ids);
 if cardinality(current_ids)<>cardinality(requested) or current_ids<>requested
  or cardinality(requested)<>(select count(distinct value#>>'{}') from jsonb_array_elements(p_ids)) then raise exception 'INVALID_INPUT';end if;
 update public.questions set position=position+1000000 where topic_id=t.id;
 for item in select value from jsonb_array_elements(p_ids) loop
  update public.questions set position=v_position,updated_at=clock_timestamp()
  where id=(item#>>'{}')::uuid and topic_id=t.id;
  v_position:=v_position+1;
 end loop;
 update public.topics set ready=false,content_version=content_version+1 where id=t.id;
 return jsonb_build_object('version',t.content_version+1);
end$$;

do $$declare f record;begin
 for f in select p.oid::regprocedure signature from pg_proc p join pg_namespace n on n.oid=p.pronamespace
  where n.nspname='public' and p.proname like 'teacher\_%' escape '\'
   and p.proname in('teacher_content_actor','teacher_topics_get','teacher_topic_create','teacher_topic_update',
    'teacher_topics_rename_subject','teacher_topic_usage','teacher_topic_copy','teacher_topic_delete',
    'teacher_topic_questions_get','teacher_question_valid','teacher_question_create','teacher_question_update',
    'teacher_question_delete','teacher_questions_order')
 loop execute format('revoke all on function %s from public,anon,authenticated',f.signature);
  execute format('grant execute on function %s to service_role',f.signature);
 end loop;
end$$;
