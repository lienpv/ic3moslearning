begin;
create or replace function public.bank_entity_get(p_token text,p_kind text,p_id text)
returns jsonb language sql stable security definer set search_path='' as $$select x from jsonb_array_elements(public.teacher_question_bank_get(p_token)->p_kind)x where x->>'id'=p_id$$;
create or replace function public.bank_write(p_token text,p_kind text,p_id text,p_version bigint,p_input jsonb,p_delete boolean default false)
returns jsonb language plpgsql security definer set search_path='' as $$
declare a jsonb;uid uuid;p public.bank_programs;s public.bank_subjects;t public.topics;parent record;newid text;caption text;begin
 a:=public.teacher_content_actor(p_token);uid:=(a->>'id')::uuid;
 perform pg_advisory_xact_lock(hashtextextended('bank:mutation',0));
 if p_kind not in('programs','subjects','tests') or jsonb_typeof(p_input) is distinct from 'object' then raise exception 'INVALID_INPUT';end if;
 if p_input?'title' and(jsonb_typeof(p_input->'title')<>'string' or char_length(btrim(p_input->>'title')) not between 1 and case when p_kind='subjects' then 120 else 160 end) then raise exception 'INVALID_INPUT';end if;
 if p_id is null and not(p_input?'title') then raise exception 'INVALID_INPUT';end if;
 if p_kind='programs' then
  if p_id is not null then
   select * into p from public.bank_programs where id=p_id::uuid for update;if not found then raise exception 'NOT_FOUND';end if;
   if not public.bank_program_can_edit(uid,p.id) then raise exception 'FORBIDDEN';end if;
   if p_version is null or p.version<>p_version then raise exception 'CONFLICT';end if;
   if p_delete then if exists(select 1 from public.bank_subjects where program_id=p.id)then raise exception 'BANK_NOT_EMPTY';end if;delete from public.bank_programs where id=p.id;return jsonb_build_object('id',p_id);end if;
   if p_input?'grade' and (p_input->>'grade')::smallint<>p.grade and exists(select 1 from public.bank_subjects where program_id=p.id)then raise exception 'BANK_NOT_EMPTY';end if;
   update public.bank_programs set title=coalesce(btrim(p_input->>'title'),title),grade=coalesce((p_input->>'grade')::smallint,grade),version=version+1 where id=p.id;newid:=p_id;
  else
   if coalesce(p_input->>'grade','') not in('3','4','5') then raise exception 'INVALID_INPUT';end if;
   insert into public.bank_programs(title,grade,owner_id)values(btrim(p_input->>'title'),(p_input->>'grade')::smallint,uid)returning id::text into newid;
  end if;
 elsif p_kind='subjects' then
  if p_id is not null then
   select * into s from public.bank_subjects where id=p_id::uuid for update;if not found then raise exception 'NOT_FOUND';end if;
   if not public.bank_subject_can_edit(uid,s.id)then raise exception 'FORBIDDEN';end if;if p_version is null or s.version<>p_version then raise exception 'CONFLICT';end if;
   if p_delete then if exists(select 1 from public.topics where bank_subject_id=s.id)then raise exception 'BANK_NOT_EMPTY';end if;delete from public.bank_subjects where id=s.id;return jsonb_build_object('id',p_id);end if;
  end if;
  select * into p from public.bank_programs where id=coalesce((p_input->>'programId')::uuid,s.program_id) for update;if not found then raise exception 'NOT_FOUND';end if;
  if not public.bank_program_can_edit(uid,p.id)then raise exception 'FORBIDDEN';end if;
  if p_id is not null and s.program_id<>p.id then select * into parent from public.bank_subject_policy(s.id);if parent.grade<>p.grade or parent.owner_id is distinct from p.owner_id then raise exception 'INVALID_INPUT';end if;end if;
  if p_id is null then insert into public.bank_subjects(program_id,title)values(p.id,btrim(p_input->>'title'))returning id::text into newid;
  else update public.bank_subjects set program_id=p.id,title=coalesce(btrim(p_input->>'title'),title),version=version+1 where id=s.id;newid:=p_id;end if;
 else
  if p_id is not null then
   select * into t from public.topics where id=p_id for update;if not found then raise exception 'NOT_FOUND';end if;
   if not public.bank_test_can_edit(uid,t.id)then raise exception 'FORBIDDEN';end if;if p_version is null or t.content_version<>p_version then raise exception 'CONFLICT';end if;
   if p_delete then perform public.teacher_topic_delete(p_token,t.id,p_version);return jsonb_build_object('id',p_id);end if;
  end if;
  select * into s from public.bank_subjects where id=coalesce((p_input->>'subjectId')::uuid,t.bank_subject_id) for update;if not found then raise exception 'NOT_FOUND';end if;
  if not public.bank_subject_can_edit(uid,s.id)then raise exception 'FORBIDDEN';end if;select * into parent from public.bank_subject_policy(s.id);
  if p_id is not null and(parent.grade<>t.khoi or parent.owner_id is distinct from t.owner_id)then raise exception 'INVALID_INPUT';end if;
  caption:=coalesce(btrim(p_input->>'title'),t.test);
  if exists(select 1 from public.topics where bank_subject_id=s.id and lower(btrim(test))=lower(caption) and id is distinct from p_id)then raise exception 'BANK_NAME_EXISTS';end if;
  if p_input?'formId' and p_input->>'formId' is not null and p_input->>'formId'!~'^[A-Za-z0-9_-]{10,200}$'then raise exception 'INVALID_INPUT';end if;
  if p_id is null then
   loop newid:='gv'||nextval('public.topic_seq');exit when not exists(select 1 from public.topics where id=newid);end loop;
   insert into public.topics(id,khoi,chude,test,kind,owner_id,bank_subject_id,legacy_form_id,external_id)values(newid,parent.grade,s.title,caption,'shared',parent.owner_id,s.id,p_input->>'formId',p_input->>'externalId');
  else
   update public.topics set test=caption,bank_subject_id=s.id,legacy_form_id=case when p_input?'formId' then p_input->>'formId' else legacy_form_id end,
    ready=case when p_input?'formId' and legacy_form_id is distinct from p_input->>'formId' then false else ready end,content_version=content_version+1 where id=t.id;newid:=p_id;
  end if;
 end if;
 return public.bank_entity_get(p_token,p_kind,newid);
exception when unique_violation then raise exception 'BANK_NAME_EXISTS';when invalid_text_representation or check_violation then raise exception 'INVALID_INPUT';end$$;
create or replace function public.bank_share(p_actor uuid,p_kind text,p_id text,p_scope text,p_school uuid)
returns void language plpgsql security definer set search_path='' as $$
declare p public.bank_programs;s public.bank_subjects;t public.topics;parent record;begin
 if not exists(select 1 from public.users where id=p_actor and role='admin')then raise exception 'FORBIDDEN';end if;
 if p_scope is null or p_scope not in('private','school','system') or(p_scope='school' and(p_school is null or not exists(select 1 from public.schools where id=p_school)))or(p_scope<>'school' and p_school is not null)then raise exception 'INVALID_INPUT';end if;
 if p_kind='programs' then
  select * into p from public.bank_programs where id=p_id::uuid for update;if not found then raise exception 'NOT_FOUND';end if;
  update public.bank_subjects set scope='private',scope_school_id=null,version=version+1 where program_id=p.id;
  update public.topics set bank_scope='private',bank_scope_school_id=null,content_version=content_version+1 where bank_subject_id in(select id from public.bank_subjects where program_id=p.id);
  update public.bank_programs set scope=p_scope,scope_school_id=p_school,owner_id=case when p_scope='private' and owner_id is null then p_actor else owner_id end,version=version+1 where id=p.id;
 elsif p_kind='subjects' then
  select * into s from public.bank_subjects where id=p_id::uuid for update;if not found then raise exception 'NOT_FOUND';end if;
  select * into p from public.bank_programs where id=s.program_id for update;if p.scope<>'private' then raise exception 'BANK_SCOPE_INHERITED';end if;
  update public.topics set bank_scope='private',bank_scope_school_id=null,content_version=content_version+1 where bank_subject_id=s.id;
  update public.bank_subjects set scope=p_scope,scope_school_id=p_school,version=version+1 where id=s.id;
 elsif p_kind='tests' then
  select * into t from public.topics where id=p_id for update;if not found then raise exception 'NOT_FOUND';end if;
  select * into parent from public.bank_subject_policy(t.bank_subject_id);if parent.effective_scope<>'private'then raise exception 'BANK_SCOPE_INHERITED';end if;
  update public.topics set bank_scope=p_scope,bank_scope_school_id=p_school,content_version=content_version+1 where id=t.id;
 else raise exception 'INVALID_INPUT';end if;
end$$;
create or replace function public.teacher_question_bank_mutate(p_token_hash text,p_request_id uuid,p_fingerprint text,p_action text,p_input jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare a jsonb;uid uuid;r public.teacher_content_receipts;result jsonb;item jsonb;current jsonb;kind text;school uuid;row_input jsonb;begin
 a:=public.teacher_content_actor(p_token_hash);uid:=(a->>'id')::uuid;
 if p_action='sharing' and a->>'role' is distinct from 'admin' then raise exception 'FORBIDDEN';end if;
 if p_request_id is null or p_fingerprint is null or p_fingerprint!~'^[a-f0-9]{64}$' or jsonb_typeof(p_input)is distinct from'object'then raise exception 'INVALID_INPUT';end if;
 perform pg_advisory_xact_lock(hashtextextended('bank:mutation',0));
 select * into r from public.teacher_content_receipts where teacher_id=uid and request_id=p_request_id;if found then if r.fingerprint<>p_fingerprint then raise exception 'CONFLICT';end if;return r.result;end if;
 if p_action='sharing'then
  if a->>'role'<>'admin'then raise exception 'FORBIDDEN';end if;kind:=p_input->>'kind';
  if jsonb_typeof(p_input->'items')is distinct from'array'or jsonb_array_length(p_input->'items')not between 1 and 200 then raise exception 'INVALID_INPUT';end if;
  if(select count(distinct x->>'id')from jsonb_array_elements(p_input->'items')x)<>jsonb_array_length(p_input->'items')then raise exception 'INVALID_INPUT';end if;
  school:=(p_input->>'schoolId')::uuid;
  for item in select value from jsonb_array_elements(p_input->'items')loop current:=public.bank_entity_get(p_token_hash,kind,item->>'id');if current is null then raise exception 'NOT_FOUND';end if;if(current->>'version')::bigint is distinct from(item->>'version')::bigint then raise exception 'CONFLICT';end if;end loop;
  for item in select value from jsonb_array_elements(p_input->'items')loop perform public.bank_share(uid,kind,item->>'id',p_input->>'scope',school);end loop;
  result:=jsonb_build_object('catalog',public.teacher_question_bank_get(p_token_hash));
 elsif p_action='import'then
  kind:=p_input->>'kind';if jsonb_typeof(p_input->'rows')is distinct from'array'or jsonb_array_length(p_input->'rows')not between 1 and 200 then raise exception 'INVALID_INPUT';end if;result:='[]'::jsonb;
  for item in select value from jsonb_array_elements(p_input->'rows')loop row_input:=item||jsonb_strip_nulls(jsonb_build_object('programId',p_input->'programId','subjectId',p_input->'subjectId'));result:=result||jsonb_build_array(public.bank_write(p_token_hash,kind,null,null,row_input,false));end loop;
  result:=jsonb_build_object('added',result);
 else
  kind:=split_part(p_action,':',1);result:=public.bank_write(p_token_hash,kind,p_input->>'id',(p_input->>'version')::bigint,p_input,split_part(p_action,':',2)='delete');
 end if;
 insert into public.teacher_content_receipts(teacher_id,request_id,fingerprint,result)values(uid,p_request_id,p_fingerprint,result);return result;
exception when invalid_text_representation then raise exception 'INVALID_INPUT';end$$;
-- Apply the same read/edit policy to older API paths, without changing their wire format.
do $$declare f record;src text;patched text;begin
 for f in select p.oid from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname in('teacher_topic_create','teacher_topic_update','teacher_topic_usage','teacher_topic_copy','teacher_topic_delete','teacher_topic_questions_get','teacher_question_create','teacher_question_update','teacher_question_delete','teacher_questions_order','teacher_forms_context','teacher_forms_commit','teacher_quiz_context','teacher_media_allowed','teacher_import_workbook')loop
 src:=pg_get_functiondef(f.oid);patched:=src;
 patched:=replace(patched,'if t.kind<>''teacher'' or t.owner_id<>uid then','if not public.bank_test_can_edit(uid,t.id) then');
 patched:=replace(patched,'if t.kind=''teacher'' and t.owner_id<>uid then','if not public.bank_test_can_read(uid,t.id) then');
 patched:=replace(patched,'if source.kind not in(''shared'',''teacher'') or (source.kind=''teacher'' and source.owner_id<>uid) then','if not public.bank_test_can_read(uid,source.id) then');
 patched:=replace(patched,'if s.kind=''teacher'' and s.owner_id<>u.id then','if not public.bank_test_can_read(u.id,s.id) then');
 patched:=replace(patched,'elsif t.kind=''teacher'' and t.owner_id<>u.id then','elsif not public.bank_test_can_edit(u.id,t.id) then');
 patched:=replace(patched,'if (t.kind=''shared'' and u.role<>''admin'') or (t.kind=''teacher'' and t.owner_id<>u.id) then','if not public.bank_test_can_edit(u.id,t.id) then');
 patched:=replace(patched,'(t.kind=''shared'' or t.owner_id=p_actor_id)','public.bank_test_can_read(p_actor_id,t.id)');
 if patched<>src then execute patched;end if;
 end loop;
end$$;
-- Legacy writes still must not create/update a child inside a readonly shared parent.
do $$declare f record;src text;begin
 for f in select p.oid,p.proname from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname in('teacher_topic_create','teacher_topic_copy','teacher_forms_commit','teacher_import_workbook')loop
 src:=pg_get_functiondef(f.oid);
 if f.proname='teacher_topic_create'then src:=replace(src,'result:=jsonb_build_object(''id'',new_id','if not public.bank_test_can_edit(uid,new_id) then raise exception ''FORBIDDEN'';end if; result:=jsonb_build_object(''id'',new_id');
 elsif f.proname='teacher_topic_copy'then src:=replace(src,'select count(*) into question_count','if not public.bank_test_can_assign(uid,new_id) then raise exception ''FORBIDDEN'';end if; select count(*) into question_count');
 elsif f.proname='teacher_forms_commit'then src:=replace(src,'delete from public.questions where topic_id=target;','if not public.bank_test_can_edit(u.id,target) then raise exception ''FORBIDDEN'';end if; delete from public.questions where topic_id=target;');
 else src:=replace(src,'if not found then raise exception ''CONFLICT'';end if;', 'if not found then raise exception ''CONFLICT'';end if; if not public.bank_test_can_edit(uid,topic_id) then raise exception ''FORBIDDEN'';end if;');end if;
 execute src;
 end loop;
end$$;
create or replace function public.teacher_topics_get(p_token_hash text,p_khoi smallint)
returns jsonb language sql stable security definer set search_path='' as $$select coalesce(jsonb_agg(x),'[]'::jsonb)from jsonb_array_elements(public.teacher_question_bank_get(p_token_hash)->'tests')x where(x->>'grade')::smallint=p_khoi$$;
create or replace function public.teacher_catalog(p_token_hash text)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare a jsonb;uid uuid;begin a:=public.teacher_content_actor(p_token_hash);uid:=(a->>'id')::uuid;
 return jsonb_build_object('classes',coalesce((select jsonb_agg(jsonb_build_object('id',c.id,'name',c.name,'grade',c.khoi,'note',c.note,'locked',c.locked,'students',(select count(*)from public.students where class_id=c.id))order by c.name)from public.classes c where c.teacher_id=uid),'[]'::jsonb),
 'students',coalesce((select jsonb_agg(jsonb_build_object('id',s.id,'classId',s.class_id,'externalId',s.external_id,'fullName',s.full_name,'note',s.note)order by c.name,s.full_name)from public.students s join public.classes c on c.id=s.class_id where c.teacher_id=uid),'[]'::jsonb),
 'topics',public.teacher_question_bank_get(p_token_hash)->'tests');end$$;
create or replace function public.bank_attach_topic()
returns trigger language plpgsql security definer set search_path='' as $$
declare p record;caption text;pid uuid;sid uuid;begin
 if tg_op='UPDATE'and new.bank_subject_id=old.bank_subject_id and new.chude is distinct from old.chude then
  select program_id into pid from public.bank_subjects where id=old.bank_subject_id;
  select id into sid from public.bank_subjects where program_id=pid and lower(btrim(title))=lower(btrim(new.chude));
  if sid is null then insert into public.bank_subjects(program_id,title)values(pid,btrim(new.chude))returning id into sid;end if;new.bank_subject_id:=sid;
 end if;
 if new.bank_subject_id is null then new.bank_subject_id:=public.bank_legacy_subject(new.owner_id,new.khoi,new.chude,new.kind='shared');end if;
 select * into p from public.bank_subject_policy(new.bank_subject_id);if not found or p.grade<>new.khoi then raise exception 'INVALID_INPUT';end if;
 select title into caption from public.bank_subjects where id=new.bank_subject_id;new.chude:=caption;new.owner_id:=p.owner_id;
 new.kind:=case when p.effective_scope<>'private'or new.bank_scope<>'private'then 'shared'else 'teacher'end;return new;
end$$;
create or replace function public.teacher_topics_rename_subject(p_token_hash text,p_khoi smallint,p_from text,p_to text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare a jsonb;uid uuid;sid uuid;v bigint;n integer;begin a:=public.teacher_content_actor(p_token_hash);uid:=(a->>'id')::uuid;
 if p_to is null or char_length(btrim(p_to))not between 1 and 120 or p_from=p_to then raise exception 'INVALID_INPUT';end if;
 if(select count(distinct bank_subject_id)from public.topics where owner_id=uid and khoi=p_khoi and chude=p_from and public.bank_test_can_edit(uid,id))<>1 then raise exception 'CONFLICT';end if;
 select bank_subject_id into sid from public.topics where owner_id=uid and khoi=p_khoi and chude=p_from limit 1;
 select version into v from public.bank_subjects where id=sid;select count(*)into n from public.topics where bank_subject_id=sid;
 perform public.bank_write(p_token_hash,'subjects',sid::text,v,jsonb_build_object('title',p_to),false);return jsonb_build_object('changed',n);end$$;
do $$declare f record;begin for f in select p.oid::regprocedure signature from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and(p.proname like 'bank_%'or p.proname='teacher_question_bank_mutate')loop execute format('revoke all on function %s from public,anon,authenticated',f.signature);execute format('grant execute on function %s to service_role',f.signature);end loop;end$$;
-- A child's sharing controls are locked while a shared ancestor determines its scope.
do $$declare src text;begin
 src:=pg_get_functiondef('public.teacher_question_bank_get(text)'::regprocedure);
 src:=replace(src,'''canShare'',is_admin)order by p.grade,s.title','''canShare'',is_admin and (select scope from public.bank_programs where id=s.program_id)=''private'')order by p.grade,s.title');
 src:=replace(src,'''canShare'',is_admin)order by t.khoi,t.chude','''canShare'',is_admin and (select effective_scope from public.bank_subject_policy(t.bank_subject_id))=''private'')order by t.khoi,t.chude');
 execute src;
end$$;

-- All old and new bank writers acquire the same tree lock before any row lock.
do $$declare f record;src text;begin
 for f in select p.oid from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public'and p.proname in('teacher_topic_create','teacher_topic_update','teacher_topics_rename_subject','teacher_topic_copy','teacher_topic_delete','teacher_question_create','teacher_question_update','teacher_question_delete','teacher_questions_order','teacher_content_mutation','teacher_forms_commit','teacher_quiz_ready','teacher_import_workbook')loop
 src:=pg_get_functiondef(f.oid);
 if position('bank:mutation' in src)=0 then src:=regexp_replace(src,'\mbegin\M',$lock$begin
 perform pg_advisory_xact_lock(hashtextextended('bank:mutation',0));$lock$,'i');execute src;end if;
 end loop;
end$$;

commit;
