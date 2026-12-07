-- An explicit queue click is a manual opt-in for one revision, never a backlog refill.
create or replace function public.queue_confirmed_editorial_revision(p_item_id uuid,p_revision integer,p_actor bigint,p_owner boolean default false)
returns jsonb language plpgsql set search_path to ''
as $queue$
declare
 n public.news_items%rowtype;
 settings public.bot_settings%rowtype;
 step_minutes integer;
 queue_capacity integer;
 occupied integer;
 slot timestamptz;
 collisions integer:=0;
begin
 if p_actor is null or p_actor<1 or p_item_id is null or p_revision is null or p_revision<1 then
  return jsonb_build_object('error','queue_invalid_request');
 end if;
 if p_owner is not true and not exists(select 1 from public.telegram_assistants where telegram_user_id=p_actor and active) then
  return jsonb_build_object('error','access_denied');
 end if;
 perform pg_catalog.pg_advisory_xact_lock(728194207);
 select * into settings from public.bot_settings where id='main' for update;
 if not found then return jsonb_build_object('error','queue_settings_unavailable'); end if;
 select * into n from public.news_items where id=p_item_id and telegram_chat_id=p_actor for update;
 if not found then return jsonb_build_object('error','access_denied'); end if;
 if n.editorial_revision<>p_revision then return jsonb_build_object('error','stale_editorial_revision'); end if;
 if n.published or n.telegram_message_id is not null or n.review_status='rejected' or n.publication_state<>'idle' then
  return jsonb_build_object('error','publication_locked');
 end if;
 if n.scheduled_at is not null then
  if n.manual_schedule is not true or n.approved_revision is distinct from p_revision or n.review_status<>'approved' then return jsonb_build_object('error','schedule_conflict'); end if;
  return jsonb_build_object('ok',true,'already',true,'scheduled_at',n.scheduled_at,'enabled',settings.auto_publish is true);
 end if;
 if n.telegram_preview_message_id is null or coalesce(n.graphic_image_url,'')!~'^https://' then
  return jsonb_build_object('error','preview_required');
 end if;
 step_minutes:=greatest(5,least(coalesce(settings.schedule_interval_minutes,60),1440));
 queue_capacity:=greatest(1,least(coalesce(settings.queue_limit,10),50));
 select count(*) into occupied from public.news_items x
  where x.id<>n.id and not x.published and x.telegram_message_id is null and x.scheduled_at is not null
   and x.publication_state in('idle','claimed','sending') and x.review_status in('approved','publishing');
 if occupied>=queue_capacity then return jsonb_build_object('error','publication_queue_full'); end if;
 slot:=date_trunc('minute',now())+make_interval(mins=>step_minutes+1);
 while exists(select 1 from public.news_items x
  where x.id<>n.id and not x.published and x.telegram_message_id is null
   and x.publication_state in('idle','claimed','sending') and x.review_status in('approved','publishing')
   and x.scheduled_at>slot-make_interval(mins=>step_minutes) and x.scheduled_at<slot+make_interval(mins=>step_minutes))
 loop
  collisions:=collisions+1;
  if collisions>100 then return jsonb_build_object('error','publication_queue_full'); end if;
  slot:=slot+make_interval(mins=>step_minutes);
 end loop;
 if n.expires_at is not null and slot>=n.expires_at then return jsonb_build_object('error','story_expires_before_schedule'); end if;
 if not public.approve_editorial_revision(n.id,p_revision,'telegram:'||p_actor) then
  return jsonb_build_object('error','approval_failed');
 end if;
 if not public.editorial_policy_allows(n.id) then return jsonb_build_object('error','editorial_policy_blocked'); end if;
 update public.news_items set scheduled_at=slot,manual_schedule=true,manual_schedule_revision=manual_schedule_revision+1,updated_at=now() where id=n.id;
 insert into public.bot_activity(event_type,item_id,actor,details) values('manual_scheduled',n.id,'telegram:'||p_actor,jsonb_build_object('source','queue_button','scheduled_at',slot,'revision',p_revision,'timezone','Asia/Tehran'));
 return jsonb_build_object('ok',true,'already',false,'scheduled_at',slot,'enabled',settings.auto_publish is true);
end;
$queue$;
revoke all on function public.queue_confirmed_editorial_revision(uuid,integer,bigint,boolean) from public,anon,authenticated;
grant execute on function public.queue_confirmed_editorial_revision(uuid,integer,bigint,boolean) to service_role;
