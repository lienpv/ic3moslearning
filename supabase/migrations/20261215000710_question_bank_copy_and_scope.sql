begin;
-- Copies are new private tests in an explicit destination; source IDs and image references remain immutable.
create function public.teacher_question_bank_copy(p_token_hash text,p_request_id uuid,p_fingerprint text,p_source_id text,p_source_version bigint,p_target_subject_id uuid,p_title text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare a jsonb;uid uuid;s public.topics;target record;r public.teacher_content_receipts;new_id text;caption text;result jsonb;n integer;v bigint;begin
 a:=public.teacher_content_actor(p_token_hash);uid:=(a->>'id')::uuid;
 if p_request_id is null or p_fingerprint is null or p_fingerprint!~'^[a-f0-9]{64}$'then raise exception 'INVALID_INPUT';end if;
 perform pg_advisory_xact_lock(hashtextextended('bank:mutation',0));
 select * into r from public.teacher_content_receipts where teacher_id=uid and request_id=p_request_id;
 if found then if r.fingerprint<>p_fingerprint then raise exception 'CONFLICT';end if;return r.result;end if;
 select * into s from public.topics where id=p_source_id for share;
 if not found then raise exception 'NOT_FOUND';end if;
 if not public.bank_test_can_read(uid,s.id)then raise exception 'FORBIDDEN';end if;
 if p_source_version is null or s.content_version<>p_source_version then raise exception 'CONFLICT';end if;
 select * into target from public.bank_subject_policy(p_target_subject_id);
 if not found then raise exception 'NOT_FOUND';end if;
 if target.owner_id is distinct from uid or target.effective_scope<>'private' or target.grade<>s.khoi then raise exception 'FORBIDDEN';end if;
 caption:=coalesce(nullif(btrim(p_title),''),s.test);
 if char_length(caption)not between 1 and 160 then raise exception 'INVALID_INPUT';end if;
 if exists(select 1 from public.topics where bank_subject_id=p_target_subject_id and lower(btrim(test))=lower(caption))then raise exception 'BANK_NAME_EXISTS';end if;
 loop new_id:='gv'||nextval('public.topic_seq');exit when not exists(select 1 from public.topics where id=new_id);end loop;
 insert into public.topics(id,khoi,chude,test,kind,owner_id,bank_subject_id,bank_scope,copied_from_topic_id,legacy_form_id,raw_total,ready)
 values(new_id,s.khoi,(select title from public.bank_subjects where id=p_target_subject_id),caption,'teacher',uid,p_target_subject_id,'private',s.id,s.legacy_form_id,0,false);
 insert into public.questions(topic_id,position,legacy_id,qtype,body,options,rows,answer,points,image,required)
 select new_id,position,legacy_id,qtype,body,options,rows,answer,points,image,required from public.questions where topic_id=s.id order by position;
 select count(*)into n from public.questions where topic_id=new_id;
 update public.topics set raw_total=coalesce((select sum(points)from public.questions where topic_id=new_id),0),ready=s.ready where id=new_id;
 if not public.assignment_topic_ready(new_id)then update public.topics set ready=false where id=new_id;end if;
 select content_version into v from public.topics where id=new_id;
 result:=jsonb_build_object('id',new_id,'version',v,'questions',n);
 insert into public.teacher_content_receipts(teacher_id,request_id,fingerprint,result)values(uid,p_request_id,p_fingerprint,result);return result;
end$$;
revoke all on function public.teacher_question_bank_copy(text,uuid,text,text,bigint,uuid,text)from public,anon,authenticated;
grant execute on function public.teacher_question_bank_copy(text,uuid,text,text,bigint,uuid,text)to service_role;

-- Reject legacy renames that cross into a shared subject, including atomic rollback after trigger projections.
do $$declare src text;begin
 src:=pg_get_functiondef('public.teacher_topic_update(text,text,bigint,jsonb)'::regprocedure);
 src:=replace(src,'update public.topics set chude=', $patch$if p_changes?'chude' and exists(select 1 from public.bank_subjects s where s.program_id=(select program_id from public.bank_subjects where id=t.bank_subject_id)and lower(btrim(s.title))=lower(btrim(p_changes->>'chude'))and not public.bank_subject_can_edit(uid,s.id))then raise exception 'FORBIDDEN';end if;
 update public.topics set chude=$patch$);
 src:=replace(src,'return jsonb_build_object(''version'',t.content_version+1);',$patch$if not public.bank_test_can_edit(uid,t.id)then raise exception 'FORBIDDEN';end if;
 return jsonb_build_object('version',t.content_version+1);$patch$);execute src;
end$$;
-- Assignment permission is independent of edit privileges: even admin must assign their own private copy.
do $$declare f record;src text;begin
 for f in select p.oid,p.proname from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public'and p.proname in('teacher_assignments_put','teacher_assignments_copy','teacher_assignment_action')loop
 src:=pg_get_functiondef(f.oid);
 src:=replace(src,'(t.kind=''teacher'' and t.owner_id<>(actor->>''id'')::uuid)','(not public.bank_test_can_assign((actor->>''id'')::uuid,t.id))');
 src:=replace(src,'(t.kind=''teacher''and t.owner_id<>(actor->>''id'')::uuid)','(not public.bank_test_can_assign((actor->>''id'')::uuid,t.id))');
 if position('bank:mutation'in src)=0 then src:=regexp_replace(src,'\mbegin\M',$lock$begin
 perform pg_advisory_xact_lock(hashtextextended('bank:mutation',0));$lock$,'i');end if;execute src;
 end loop;
 src:=pg_get_functiondef('public.teacher_catalog(text)'::regprocedure);
 src:=replace(src,'return jsonb_build_object(''classes'',','return jsonb_build_object(''actorId'',uid,''classes'',');execute src;
end$$;

create or replace function public.student_topics(p_token_hash text)returns jsonb language plpgsql stable security definer set search_path='' as $$
declare a jsonb;items jsonb;begin
 a:=public.student_actor(p_token_hash);
 select x.items into items from public.assignments x where class_id=(a->>'classId')::uuid and day=(clock_timestamp()at time zone'Asia/Ho_Chi_Minh')::date order by task_no desc limit 1;
 return coalesce((select jsonb_agg(jsonb_build_object('id',t.id,'chude',t.chude,'test',t.test,'programId',p.id,'programTitle',p.title)order by p.title,t.chude,t.test)
 from public.topics t join public.bank_subjects s on s.id=t.bank_subject_id join public.bank_programs p on p.id=s.program_id
 where t.ready and t.khoi=(a->>'grade')::int and t.owner_id=(a->>'teacherId')::uuid and public.bank_test_can_read((a->>'teacherId')::uuid,t.id)
 and exists(select 1 from jsonb_array_elements(coalesce(items,'[]'))i where i->>'topicId'=t.id)),'[]');end$$;
-- Results use the frozen title where possible; revoked legacy content falls back to its stable ID.
create or replace function public.student_today(p_token_hash text)returns jsonb language plpgsql stable security definer set search_path='' as $$
declare a jsonb;x public.assignments;tasks jsonb:='[]';items jsonb;history jsonb;today date:=(clock_timestamp()at time zone'Asia/Ho_Chi_Minh')::date;uid uuid;begin
 a:=public.student_actor(p_token_hash);uid:=(a->>'teacherId')::uuid;
 for x in select * from public.assignments where class_id=(a->>'classId')::uuid and day=today order by task_no loop
  select coalesce(jsonb_agg(jsonb_build_object('topicId',i->>'topicId','chude',t.chude,'test',t.test,'times',(i->>'times')::integer,'thr',(i->>'thr')::integer,'done',least((i->>'times')::integer,(select count(*)from public.submissions sub where sub.student_id=(a->>'id')::uuid and sub.class_id=x.class_id and sub.day=today and sub.task_no=x.task_no and sub.topic_id=i->>'topicId'and sub.passed is true)))order by n),'[]')into items
  from jsonb_array_elements(x.items)with ordinality e(i,n)join public.topics t on t.id=i->>'topicId'where t.owner_id=uid and public.bank_test_can_read(uid,t.id);
  if jsonb_array_length(items)>0 then
   tasks:=tasks||jsonb_build_array(jsonb_build_object('no',x.task_no,'reported',exists(select 1 from public.task_reports r where r.class_id=x.class_id and r.student_id=(a->>'id')::uuid and r.day=today and r.task_no=x.task_no),'reportedAt',(select max(reported_at)from public.task_reports where class_id=x.class_id and day=today and task_no=x.task_no and student_id=(a->>'id')::uuid),'items',items));
  end if;
 end loop;
 select coalesce(jsonb_agg(jsonb_build_object('attemptId',s.attempt_id,'topicId',s.topic_id,
 'chude',coalesce(v.question_snapshot->'topic'->>'chude',case when public.bank_test_can_read(uid,t.id)then t.chude else ''end),
 'test',coalesce(v.question_snapshot->'topic'->>'test',case when public.bank_test_can_read(uid,t.id)then t.test else s.topic_id end),
 'score',s.score,'passed',s.passed,'submittedAt',s.submitted_at,'taskNo',s.task_no)order by s.submitted_at desc),'[]')into history
 from public.submissions s join public.topics t on t.id=s.topic_id left join public.attempts att on att.id=s.attempt_id left join public.topic_versions v on v.id=att.version_id
 where s.student_id=(a->>'id')::uuid and s.class_id=(a->>'classId')::uuid and s.day=today;
 return jsonb_build_object('className',(select name from public.classes where id=(a->>'classId')::uuid),'grade',(a->>'grade')::integer,'day',today,'tasks',tasks,'history',history,'topics',public.student_topics(p_token_hash));end$$;
do $$declare src text;begin
 src:=pg_get_functiondef('public.student_quiz_source(text,text,boolean,uuid)'::regprocedure);
 src:=replace(src,'(kind=''shared'' or owner_id=(a->>''teacherId'')::uuid)','(owner_id=(a->>''teacherId'')::uuid and public.bank_test_can_read((a->>''teacherId'')::uuid,id))');execute src;
 src:=pg_get_functiondef('public.teacher_dashboard_source(text,date,uuid,integer)'::regprocedure);
 src:=replace(src,'t.kind=''shared'' or t.owner_id=uid','public.bank_test_can_read(uid,t.id)');execute src;
 src:=pg_get_functiondef('public.teacher_overview(text)'::regprocedure);
 src:=replace(src,'(kind=''shared'' or owner_id=uid)','public.bank_test_can_read(uid,id)');
 src:=replace(src,'(t.kind=''shared'' or t.owner_id=uid)','public.bank_test_can_read(uid,t.id)');execute src;
end$$;

-- Teacher history must not reveal current labels after the original sharing is withdrawn.
do $$declare src text;begin
 src:=pg_get_functiondef('public.teacher_assignments_get(text,date,uuid)'::regprocedure);
 src:=replace(src,'''chude'',t.chude,''test'',t.test)', $labels$'chude',coalesce((select v.question_snapshot->'topic'->>'chude'from public.attempts a join public.topic_versions v on v.id=a.version_id where a.class_id=assn.class_id and a.day=assn.day and a.task_no=assn.task_no and a.topic_id=t.id order by a.created_at desc limit 1),case when public.bank_test_can_read(uid,t.id)then t.chude else ''end),'test',coalesce((select v.question_snapshot->'topic'->>'test'from public.attempts a join public.topic_versions v on v.id=a.version_id where a.class_id=assn.class_id and a.day=assn.day and a.task_no=assn.task_no and a.topic_id=t.id order by a.created_at desc limit 1),case when public.bank_test_can_read(uid,t.id)then t.test else t.id end))$labels$);execute src;
 src:=pg_get_functiondef('public.teacher_results_source(text,date,uuid,text,text)'::regprocedure);
 src:=replace(src,'t.id topic_id,t.chude,t.test,',$labels$t.id topic_id,
 coalesce((array_agg(v.question_snapshot->'topic'->>'chude'order by sub.submitted_at desc)filter(where v.id is not null))[1],case when public.bank_test_can_read(uid,t.id)then t.chude else ''end)chude,
 coalesce((array_agg(v.question_snapshot->'topic'->>'test'order by sub.submitted_at desc)filter(where v.id is not null))[1],case when public.bank_test_can_read(uid,t.id)then t.test else t.id end)test,$labels$);
 src:=replace(src,'join public.topics t on t.id=sub.topic_id',$joins$join public.topics t on t.id=sub.topic_id
 left join public.attempts a on a.id=sub.attempt_id left join public.topic_versions v on v.id=a.version_id$joins$);execute src;
end$$;

commit;
