-- Excel identities are stable across retries/reordering; legacy identities remain untouched.
alter table public.students add column external_id text, add column source_name text;
create unique index students_external_id_idx on public.students(class_id,external_id) where external_id is not null;
alter table public.topics add column external_id text;
create unique index topics_external_id_idx on public.topics(owner_id,external_id) where external_id is not null;
create table public.teacher_import_receipts (
 teacher_id uuid not null references public.users on delete cascade, request_id text not null,
 fingerprint text not null, result jsonb not null, created_at timestamptz not null default now(),
 primary key(teacher_id,request_id)
);
alter table public.teacher_import_receipts enable row level security;
revoke all on public.teacher_import_receipts from public,anon,authenticated;
grant all on public.teacher_import_receipts to service_role;

create function public.teacher_import_context(p_token_hash text) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare a jsonb;uid uuid;begin
 a:=public.auth_session(p_token_hash);if a is null then raise exception 'UNAUTHENTICATED';end if;
 if a->>'kind'<>'teacher' or (a->>'mustChangePassword')::boolean then raise exception 'FORBIDDEN';end if;
 uid:=(a->>'id')::uuid;
 return jsonb_build_object(
 'classes',coalesce((select jsonb_agg(jsonb_build_object('name',c.name,'grade',c.khoi,'owned',c.teacher_id=uid,
 'students',case when c.teacher_id=uid then coalesce((select jsonb_agg(jsonb_build_object('externalId',s.external_id,'sourceName',s.source_name,'fullName',s.full_name)) from public.students s where s.class_id=c.id),'[]'::jsonb) else '[]'::jsonb end))
 from public.classes c where c.school_id=(a->>'schoolId')::uuid),'[]'::jsonb),
 'topics',coalesce((select jsonb_agg(jsonb_build_object('externalId',external_id)) from public.topics where owner_id=uid and external_id is not null),'[]'::jsonb));
end$$;

create function public.teacher_import_workbook(p_token_hash text,p_request_id text,p_fingerprint text,p_classes jsonb,p_topics jsonb,p_students jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare a jsonb;uid uuid;school uuid;item jsonb;cls public.classes;st public.students;old_receipt public.teacher_import_receipts;
 students_result jsonb:='[]';result jsonb;was_created boolean;topic_id text;begin
 a:=public.auth_session(p_token_hash);if a is null then raise exception 'UNAUTHENTICATED';end if;
 if a->>'kind'<>'teacher' or (a->>'mustChangePassword')::boolean then raise exception 'FORBIDDEN';end if;
 uid:=(a->>'id')::uuid;school:=(a->>'schoolId')::uuid;
 if p_request_id is null or p_request_id !~ '^[a-f0-9-]{36}$' or p_fingerprint is null or p_fingerprint !~ '^[a-f0-9]{64}$'
 or jsonb_typeof(p_classes) is distinct from 'array' or jsonb_typeof(p_topics) is distinct from 'array' or jsonb_typeof(p_students) is distinct from 'array' then raise exception 'INVALID_INPUT';end if;
 if jsonb_array_length(p_classes)>2000 or jsonb_array_length(p_topics)>2000 or jsonb_array_length(p_students)>5 then raise exception 'INVALID_INPUT';end if;
 -- One school lock also serializes teachers racing for the same unique class name.
 perform pg_advisory_xact_lock(hashtextextended('excel-school:'||school::text,0));
 select * into old_receipt from public.teacher_import_receipts where teacher_id=uid and request_id=p_request_id;
 if found then
  if old_receipt.fingerprint<>p_fingerprint then raise exception 'CONFLICT';end if;
  return old_receipt.result;
 end if;
 for item in select value from jsonb_array_elements(p_classes) loop
  select * into cls from public.classes where school_id=school and name=item->>'name' for update;
  if found then
   if cls.teacher_id<>uid or cls.khoi<>(item->>'grade')::int then raise exception 'CONFLICT';end if;
   update public.classes set note=item->>'note' where id=cls.id;
  else
   insert into public.classes(school_id,teacher_id,khoi,name,note) values(school,uid,(item->>'grade')::int,item->>'name',item->>'note');
  end if;
 end loop;
 for item in select value from jsonb_array_elements(p_topics) loop
  topic_id:='xlsx:'||uid::text||':'||(item->>'externalId');
  insert into public.topics(id,khoi,chude,test,kind,owner_id,legacy_form_id,external_id)
  values(topic_id,(item->>'grade')::int,item->>'subject',item->>'title','teacher',uid,item->>'formId',item->>'externalId')
  on conflict(id) do update set khoi=excluded.khoi,chude=excluded.chude,test=excluded.test,legacy_form_id=excluded.legacy_form_id,
   ready=case when public.topics.legacy_form_id is distinct from excluded.legacy_form_id or public.topics.khoi<>excluded.khoi then false else public.topics.ready end
  where public.topics.owner_id=uid;
  if not found then raise exception 'CONFLICT';end if;
 end loop;
 for item in select value from jsonb_array_elements(p_students) loop
  select * into cls from public.classes where school_id=school and name=item->>'className' for update;
  if not found or cls.teacher_id<>uid then raise exception 'FORBIDDEN';end if;
  select * into st from public.students where class_id=cls.id and external_id=item->>'externalId' for update;
  was_created:=not found;
  if not was_created then
   if st.source_name is distinct from item->>'sourceName' or st.full_name is distinct from item->>'fullName' then raise exception 'CONFLICT';end if;
   update public.students set note=item->>'note' where id=st.id;
  else
   if item->>'pinHash' is null or item->>'pinHash' !~ '^ic3-pbkdf2\$1\$600000\$[a-f0-9]{32}\$[a-f0-9]{64}$' then raise exception 'INVALID_INPUT';end if;
   if exists(select 1 from public.students where class_id=cls.id and name_key=item->>'nameKey') then raise exception 'CONFLICT';end if;
   insert into public.students(class_id,external_id,source_name,full_name,name_key,note,pin_hash)
   values(cls.id,item->>'externalId',item->>'sourceName',item->>'fullName',item->>'nameKey',item->>'note',item->>'pinHash') returning * into st;
  end if;
  students_result:=students_result||jsonb_build_array(jsonb_build_object('id',st.id,'className',cls.name,'externalId',st.external_id,'fullName',st.full_name,'created',was_created));
  if was_created then
   insert into public.resource_revisions(school_id,resource_key) values(school,'roster:'||cls.id)
   on conflict(school_id,resource_key) do update set revision=public.resource_revisions.revision+1;
  end if;
 end loop;
 result:=jsonb_build_object('students',students_result);
 insert into public.teacher_import_receipts(teacher_id,request_id,fingerprint,result) values(uid,p_request_id,p_fingerprint,result);
 return result;
end$$;
revoke all on function public.teacher_import_context(text),public.teacher_import_workbook(text,text,text,jsonb,jsonb,jsonb) from public,anon,authenticated;
grant execute on function public.teacher_import_context(text),public.teacher_import_workbook(text,text,text,jsonb,jsonb,jsonb) to service_role;
