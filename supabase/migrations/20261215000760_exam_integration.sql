begin;

create or replace function public.exam_student_state(p_token_hash text,p_topic_id text) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare actor jsonb:=public.student_actor(p_token_hash);cid uuid;sid uuid;today date;es public.exam_settings;x public.exam_state;
begin
 cid:=(actor->>'classId')::uuid;
 select c.school_id into sid from public.classes c where c.id=cid;
 today:=(clock_timestamp() at time zone 'Asia/Ho_Chi_Minh')::date;
 if not public.exam_effective(cid) then
  return jsonb_build_object('off',true,'now',clock_timestamp());
 end if;
 select * into es from public.exam_settings where school_id=sid;
 select * into x from public.exam_state where student_id=(actor->>'id')::uuid and topic_id=p_topic_id and day=today;
 if es.school_id is null then es.max_violations:=3;es.lock_minutes:=5;es.action:='redo';es.fullscreen:=false;end if;
 return jsonb_build_object('count',coalesce(x.count,0),'max',es.max_violations,'state',coalesce(x.state,'run'),
  'lockUntil',x.lock_until,'action',es.action,'fullscreen',es.fullscreen,'now',clock_timestamp());
end$$;

-- Existing teacher settings routes must obey the same effective exam/AI policy.
create or replace function public.exam_sync_school_setting() returns trigger
language plpgsql security definer set search_path='' as $$
declare es public.exam_settings;
begin
 select * into es from public.exam_settings where school_id=NEW.id;
 if NEW.exam_enabled and not OLD.exam_enabled then
  if es.school_id is null then
   insert into public.exam_settings(school_id,on,ai_enabled_before_exam)
   values(NEW.id,true,OLD.ai_enabled);
  else
   update public.exam_settings set on=true,
    ai_enabled_before_exam=coalesce(es.ai_enabled_before_exam,OLD.ai_enabled),
    updated_at=clock_timestamp() where school_id=NEW.id;
  end if;
  update public.schools set ai_enabled=false where id=NEW.id;
 elsif not NEW.exam_enabled and OLD.exam_enabled then
  if not exists(select 1 from public.classes c where c.school_id=NEW.id and c.exam_enabled) then
   if es.school_id is not null and es.ai_enabled_before_exam is not null then
    update public.schools set ai_enabled=es.ai_enabled_before_exam where id=NEW.id;
   end if;
   update public.exam_settings set on=false,ai_enabled_before_exam=null,updated_at=clock_timestamp()
   where school_id=NEW.id;
  else
   update public.exam_settings set on=true,updated_at=clock_timestamp() where school_id=NEW.id;
  end if;
 end if;
 return NEW;
end$$;

create or replace function public.exam_sync_class_setting() returns trigger
language plpgsql security definer set search_path='' as $$
declare school public.schools;es public.exam_settings;
begin
 select * into school from public.schools where id=NEW.school_id;
 select * into es from public.exam_settings where school_id=NEW.school_id;
 if NEW.exam_enabled and not OLD.exam_enabled then
  if es.school_id is null then
   insert into public.exam_settings(school_id,on,ai_enabled_before_exam)
   values(NEW.school_id,true,school.ai_enabled);
  else
   update public.exam_settings set on=true,
    ai_enabled_before_exam=coalesce(es.ai_enabled_before_exam,school.ai_enabled),
    updated_at=clock_timestamp() where school_id=NEW.school_id;
  end if;
  update public.schools set ai_enabled=false where id=NEW.school_id;
 elsif not NEW.exam_enabled and OLD.exam_enabled then
  if not school.exam_enabled and not exists(select 1 from public.classes c where c.school_id=NEW.school_id and c.exam_enabled) then
   if es.school_id is not null and es.ai_enabled_before_exam is not null then
    update public.schools set ai_enabled=es.ai_enabled_before_exam where id=NEW.school_id;
   end if;
   update public.exam_settings set on=false,ai_enabled_before_exam=null,updated_at=clock_timestamp()
   where school_id=NEW.school_id;
  else
   update public.exam_settings set on=true,updated_at=clock_timestamp() where school_id=NEW.school_id;
  end if;
 else
  update public.exam_settings set on=(school.exam_enabled or exists(select 1 from public.classes c where c.school_id=NEW.school_id and c.exam_enabled)),
   updated_at=clock_timestamp() where school_id=NEW.school_id;
 end if;
 return NEW;
end$$;

-- Cancelled attempts and exam state remain separate from task totals and history purge.
create or replace function public.exam_ai_read_allowed(p_token_hash text) returns boolean
language sql stable security definer set search_path='' as $$
 select not public.exam_effective((public.student_actor(p_token_hash)->>'classId')::uuid)
$$;

do $$declare f record;src text;needle text;begin
 select p.oid into f from pg_proc p join pg_namespace n on n.oid=p.pronamespace
  where n.nspname='public' and p.proname='teacher_question_bank_history_purge';
 if f.oid is not null then
  src:=pg_get_functiondef(f.oid);
  if position('delete from public.exam_log' in src)=0 then
   needle:='delete from public.topic_versions where topic_id=p_topic_id;';
   if position(needle in src)>0 then
    src:=replace(src,needle,
     'delete from public.exam_log where topic_id=p_topic_id;delete from public.exam_state where topic_id=p_topic_id;'||needle);
    execute src;
   end if;
  end if;
 end if;
end$$;

do $$declare f regprocedure;begin
 foreach f in array array[
 'public.exam_sync_school_setting()'::regprocedure,
 'public.exam_sync_class_setting()'::regprocedure] loop
  execute format('revoke all on function %s from public,anon,authenticated',f);
 end loop;
end$$;

commit;
