-- Keep deletion protection unchanged; distinguish history from a stale version conflict.
begin;
do $$declare src text;needle text:=$history$or exists(select 1 from public.topic_versions where topic_id=t.id) then raise exception 'CONFLICT';$history$;begin
 src:=pg_get_functiondef('public.teacher_topic_delete(text,text,bigint)'::regprocedure);
 if position('BANK_TEST_HAS_HISTORY'in src)=0 then
  if position(needle in src)=0 then raise exception 'BANK_DELETE_HISTORY_PATCH_MISSING';end if;
  src:=replace(src,needle,$history$or exists(select 1 from public.topic_versions where topic_id=t.id) then raise exception 'BANK_TEST_HAS_HISTORY';$history$);
  execute src;
 end if;
end$$;
commit;
