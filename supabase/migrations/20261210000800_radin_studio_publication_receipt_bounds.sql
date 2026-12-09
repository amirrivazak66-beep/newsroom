-- Private Telegram receipt -> existing editorial cover workflow; never schedules or publishes.
create or replace function public.adopt_radin_studio_preview(p_actor bigint,p_job uuid,p_message bigint)
returns jsonb language plpgsql set search_path to '' as $$
declare
 j public.video_persian_jobs%rowtype;
 n public.news_items%rowtype;
 r jsonb;
 adopt jsonb;
begin
 select * into j from public.video_persian_jobs where id=p_job and actor_id=p_actor for update;
 if not found or p_message is null or p_message<=0 then return jsonb_build_object('error','studio_receipt_missing'); end if;
 select details into r from public.bot_activity
  where event_type='radin_studio_private_result' and actor=p_actor::text and item_id=j.item_id
   and details->>'job_id'=p_job::text and details->>'state'='delivered'
   and details->>'telegram_message_id'=p_message::text and details->>'watermark'='radin-2x-v1'
  order by created_at desc limit 1;
 if r is null or length(coalesce(r->>'telegram_file_id','')) not between 10 and 512 or r->>'telegram_file_id' !~ '^[A-Za-z0-9_-]+$'
  or r->'source_revision' is distinct from to_jsonb(j.source_revision)
  or r->'style_revision' is distinct from to_jsonb(j.style_revision)
  or j.style_revision is distinct from j.rendered_style_revision
 then return jsonb_build_object('error','studio_receipt_stale'); end if;
 select * into n from public.news_items where id=j.item_id and telegram_chat_id=p_actor for update;
 if not found or n.published is distinct from false or n.review_status='rejected'
   or n.publication_state is distinct from 'idle' or n.scheduled_at is not null
 then return jsonb_build_object('error','studio_draft_unavailable'); end if;
 if j.state='applied' and j.output_file_id=r->>'telegram_file_id'
    and (case when j.source_kind='telegram' then n.video_file_id else n.instagram_media->j.media_index->>'file_id' end)=j.output_file_id
 then
   return jsonb_build_object('ok',true,'item_id',n.id,'token',case when n.poster_style='pending' then n.poster_choice_token else null end);
 end if;
 if j.state is distinct from 'review' or n.editorial_revision is distinct from j.source_revision
  or public.video_persian_source_matches(j,n) is distinct from true
 then return jsonb_build_object('error','studio_draft_stale'); end if;
 begin
  update public.video_persian_jobs set output_file_id=r->>'telegram_file_id' where id=j.id;
  adopt:=public.apply_video_persian(p_actor,p_job,true);
  if adopt->'ok' is distinct from 'true'::jsonb then raise exception using errcode='RD001',message='studio_adoption_rejected'; end if;
  return adopt;
 exception when sqlstate 'RD001' then
  return jsonb_build_object('error','studio_adoption_rejected');
 end;
end;
$$;
revoke all on function public.adopt_radin_studio_preview(bigint,uuid,bigint) from public,anon,authenticated;
grant execute on function public.adopt_radin_studio_preview(bigint,uuid,bigint) to service_role;
