begin;
do $check$
declare
 test_actor bigint:=100004444;
 first_id uuid:='c3f72c18-feab-469d-aa53-1cc689e7c499';
 second_id uuid:='c3f72c18-feab-469d-aa53-1cc689e7c49a';
 result jsonb;
 repeated jsonb;
 denied jsonb;
 blocked jsonb;
 facts public.news_items%rowtype;
begin
 insert into public.news_items(id,title,source_url,source_type,summary,telegram_chat_id,telegram_preview_message_id,graphic_image_url,original_image_url,review_status,publication_state,editorial_revision)
 values
  (first_id,'Queue smoke test only','https://example.com/radin-queue-smoke-first','telegram','Synthetic explicit scheduling smoke.',test_actor,999991,'https://example.com/preview.png','https://example.com/preview.png','pending','idle',1),
  (second_id,'Do not schedule control','https://example.com/radin-queue-smoke-second','telegram','Synthetic must remain pending.',test_actor,999992,'https://example.com/preview.png','https://example.com/preview.png','pending','idle',1);
 denied:=public.queue_confirmed_editorial_revision(first_id,1,test_actor+1,true);
 if denied->>'error'<>'access_denied' then raise exception 'cross-actor result %',denied;end if;
 denied:=public.queue_confirmed_editorial_revision(first_id,2,test_actor,true);
 if denied->>'error'<>'stale_editorial_revision' then raise exception 'stale result %',denied;end if;
 result:=public.queue_confirmed_editorial_revision(first_id,1,test_actor,true);
 if result->>'ok' is distinct from 'true' or result->>'already' is distinct from 'false' then raise exception 'queue result %',result;end if;
 select * into facts from public.news_items where id=first_id;
 if facts.manual_schedule is not true or facts.review_status<>'approved' or facts.scheduled_at<=now() or facts.approved_revision<>facts.editorial_revision then raise exception 'new explicit schedule proof invalid';end if;
 repeated:=public.queue_confirmed_editorial_revision(first_id,1,test_actor,true);
 if repeated->>'already' is distinct from 'true' or repeated->>'scheduled_at' is distinct from result->>'scheduled_at' then raise exception 'retry moved the schedule';end if;
 if exists(select 1 from public.news_items where id=second_id and (scheduled_at is not null or review_status<>'pending')) then raise exception 'backlog was included';end if;
 blocked:=public.claim_editorial_publication_v2(first_id,'cron',true,1,false);
 if blocked->>'error' is distinct from 'schedule_not_due' then raise exception 'future job was not blocked by schedule %',blocked;end if;
end;
$check$;
rollback;
