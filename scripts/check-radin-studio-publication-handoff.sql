begin;
do $$
declare item uuid:=gen_random_uuid(); job uuid:=gen_random_uuid(); a bigint:=990000001; rev integer; result jsonb; dup jsonb; n public.news_items%rowtype;
begin
 insert into public.news_items(id,title,source_url,source_type,telegram_chat_id,instagram_mode,instagram_media,review_status,published)
 values(item,'Internal rollback fixture','https://example.invalid/fixture/'||item,'instagram',a,'original','[{"index":0,"type":"video","file_id":"fixture-original-id"}]','pending',false)
 returning editorial_revision into rev;
 insert into public.video_persian_jobs(id,item_id,actor_id,source_revision,media_index,source_file_id,source_path,source_kind,state,output_file_id,translation,style_revision,rendered_style_revision)
 values(job,item,a,rev,0,'fixture-original-id','ig/990000001/fixture/0.mp4','instagram','review','fixture-subtitle-id',
  jsonb_build_object('headline_fa','تیتر نمونهٔ دوبله','caption_fa','این کپشن فقط برای آزمون بدون انتشار است.'),2,2);
 insert into public.bot_activity(event_type,item_id,actor,details)
 values('radin_studio_private_result',item,a::text,jsonb_build_object('state','delivered','watermark','radin-2x-v1','job_id',job,'telegram_message_id',129,'telegram_file_id','fixture-branded-dub-id','source_revision',rev,'style_revision',2));
 if public.adopt_radin_studio_preview(a,job,130)->>'error' is distinct from 'studio_receipt_stale' then raise exception 'wrong receipt accepted'; end if;
 if public.adopt_radin_studio_preview(a+1,job,129)->>'error' is distinct from 'studio_receipt_missing' then raise exception 'wrong actor accepted'; end if;
 result:=public.adopt_radin_studio_preview(a,job,129);
 if result->'ok' is distinct from 'true'::jsonb then raise exception 'valid adoption failed: %',result->>'error'; end if;
 dup:=public.adopt_radin_studio_preview(a,job,129);
 if dup is distinct from result then raise exception 'duplicate is not idempotent'; end if;
 select * into n from public.news_items where id=item;
 if n.instagram_media->0->>'file_id' is distinct from 'fixture-branded-dub-id' or n.poster_style is distinct from 'pending'
  or n.rewritten_text is distinct from 'این کپشن فقط برای آزمون بدون انتشار است.'
  or n.publication_state is distinct from 'idle' or n.published or n.scheduled_at is not null then
  raise exception 'invalid editorial state';
 end if;
end $$;
select 'receipt, ownership, idempotency, same media and no publication passed' as test;
rollback;
