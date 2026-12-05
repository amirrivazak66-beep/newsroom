alter table public.infographic_publish_queue add column publication_round integer not null default 1 check(publication_round>0),add column republication_of uuid references public.infographic_publish_queue(id);
drop index public.infographic_one_live_output;
create unique index infographic_one_live_output on public.infographic_publish_queue(job_id,image_url,channel_id,publication_round) where state in('queued','sending','sent','unknown');
create unique index infographic_one_republication_request on public.infographic_publish_queue(republication_of) where republication_of is not null and state in('queued','sending','sent','unknown');
create function public.schedule_infographic_republication(p_actor bigint,p_owner boolean,p_previous uuid,p_when timestamptz) returns jsonb language plpgsql security invoker set search_path='' as $$
declare previous public.infographic_publish_queue%rowtype;next_row public.infographic_publish_queue%rowtype;j public.infographic_studio_jobs%rowtype;settings public.bot_settings%rowtype;round_number integer;
begin
 if p_actor is null or p_actor<=0 or not coalesce(p_owner,false) and not exists(select 1 from public.telegram_assistants where telegram_user_id=p_actor and active) then return jsonb_build_object('error','access_denied');end if;
 if p_when is null or p_when<now()+interval '1 minute' or p_when>now()+interval '366 days' then return jsonb_build_object('error','future_schedule_required');end if;
 select * into previous from public.infographic_publish_queue where id=p_previous and (created_by=p_actor or p_owner) for update;
 if previous.id is null or previous.state<>'sent' or previous.photo_message_id is null then return jsonb_build_object('error','confirmed_sent_receipt_required');end if;
 select * into j from public.infographic_studio_jobs where id=previous.job_id for update;
 select * into settings from public.bot_settings where id='main' for update;
 if j.state<>'ready' or j.output_url is distinct from previous.image_url or j.fingerprint is distinct from previous.fingerprint or j.updated_at is distinct from previous.job_stamp or settings.channel_username is distinct from previous.channel_id or exists(select 1 from public.news_items n where n.id=j.item_id and n.review_status='rejected') or public.infographic_studio_source(j.actor_id,j.source_id,j.source_kind) is distinct from j.input_snapshot then return jsonb_build_object('error','source_changed');end if;
 if exists(select 1 from public.infographic_publish_queue where job_id=j.id and channel_id=previous.channel_id and state in('sending','unknown')) then return jsonb_build_object('error','prior_delivery_unresolved');end if;
 select * into next_row from public.infographic_publish_queue where republication_of=previous.id and state in('queued','sending','sent','unknown') order by created_at desc limit 1 for update;
 if next_row.id is not null then return jsonb_build_object('queue',to_jsonb(next_row),'reused',true,'auto_publish',settings.auto_publish);end if;
 if exists(select 1 from public.infographic_publish_queue where job_id=j.id and channel_id=previous.channel_id and state='queued') then return jsonb_build_object('error','already_queued');end if;
 if (select count(*) from public.infographic_publish_queue where state='queued')>=coalesce(settings.queue_limit,20) then return jsonb_build_object('error','publication_queue_full');end if;
 select coalesce(max(publication_round),0)+1 into round_number from public.infographic_publish_queue where job_id=j.id and channel_id=previous.channel_id and image_url=previous.image_url;
 insert into public.infographic_publish_queue(job_id,item_id,created_by,confirmed_as_owner,channel_id,image_url,caption,title,fingerprint,job_stamp,state,scheduled_at,confirmed_at,publication_round,republication_of)
 values(j.id,j.item_id,p_actor,p_owner,previous.channel_id,previous.image_url,previous.caption,previous.title,previous.fingerprint,previous.job_stamp,'queued',p_when,now(),round_number,previous.id) returning * into next_row;
 insert into public.bot_activity(item_id,event_type,actor,details) values(j.item_id,'infographic_republication_scheduled','telegram:'||p_actor,jsonb_build_object('queue_id',next_row.id,'previous_queue_id',previous.id,'previous_photo_message_id',previous.photo_message_id,'reason','user_reported_deleted','scheduled_at',p_when,'new_ai_calls',0));
 return jsonb_build_object('queue',to_jsonb(next_row),'auto_publish',settings.auto_publish);
end;$$;
revoke all on function public.schedule_infographic_republication(bigint,boolean,uuid,timestamptz) from public,anon,authenticated;
grant execute on function public.schedule_infographic_republication(bigint,boolean,uuid,timestamptz) to service_role;
