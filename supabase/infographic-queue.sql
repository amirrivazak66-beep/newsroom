create table public.infographic_publish_queue(
 id uuid primary key default gen_random_uuid(),job_id uuid not null references public.infographic_studio_jobs(id),item_id uuid not null references public.news_items(id),created_by bigint not null,
 confirmed_as_owner boolean not null default false,channel_id text not null,image_url text not null,caption text not null,title text not null,fingerprint text not null,job_stamp timestamptz not null,
 state text not null default 'draft' check(state in('draft','queued','sending','sent','failed','unknown','cancelled')),expires_at timestamptz not null default now()+interval '15 minutes',scheduled_at timestamptz,confirmed_at timestamptz,
 attempt_token uuid,photo_message_id bigint,caption_message_id bigint,last_error text,created_at timestamptz not null default now(),updated_at timestamptz not null default now(),
 check(channel_id~'^(@[A-Za-z0-9_]{5,32}|-100[0-9]+)$'),check(length(caption) between 1 and 3900)
);
create unique index infographic_one_live_output on public.infographic_publish_queue(job_id,image_url,channel_id) where state in('queued','sending','sent','unknown');
create index infographic_queue_due on public.infographic_publish_queue(scheduled_at) where state='queued';
alter table public.infographic_publish_queue enable row level security;
revoke all on public.infographic_publish_queue from public,anon,authenticated;
grant select,insert,update on public.infographic_publish_queue to service_role;
create policy infographic_queue_service_only on public.infographic_publish_queue for all to service_role using(true) with check(true);
create function public.infographic_queue_action(p_actor bigint,p_owner boolean,p_action text,p_id uuid default null) returns jsonb language plpgsql security invoker set search_path='' as $$
declare j public.infographic_studio_jobs%rowtype;q public.infographic_publish_queue%rowtype;settings public.bot_settings%rowtype;slot timestamptz;gap interval;i integer:=0;
begin
 if p_actor is null or p_actor<=0 or not coalesce(p_owner,false) and not exists(select 1 from public.telegram_assistants where telegram_user_id=p_actor and active) then return jsonb_build_object('error','access_denied');end if;
 if p_action='list' then return jsonb_build_object('rows',coalesce((select jsonb_agg(to_jsonb(r)) from(select id,title,state,scheduled_at,last_error,photo_message_id,caption_message_id from public.infographic_publish_queue where (p_owner or created_by=p_actor) and state<>'draft' order by created_at desc limit 15)r),'[]'::jsonb));end if;
 if p_action='quote' then
  select * into j from public.infographic_studio_jobs where id=p_id and (actor_id=p_actor or p_owner) for update;
  if j.id is null or j.state<>'ready' or j.output_url is null or not coalesce((j.extraction->>'approved')::boolean,false) then return jsonb_build_object('error','infographic_not_ready');end if;
  if exists(select 1 from public.news_items n where n.id=j.item_id and n.review_status='rejected') then return jsonb_build_object('error','story_rejected');end if;
  if public.infographic_studio_source(j.actor_id,j.source_id,j.source_kind) is distinct from j.input_snapshot then return jsonb_build_object('error','source_changed');end if;
  select * into settings from public.bot_settings where id='main';
  if coalesce(settings.channel_username,'')!~'^(@[A-Za-z0-9_]{5,32}|-100[0-9]+)$' then return jsonb_build_object('error','channel_not_configured');end if;
  select * into q from public.infographic_publish_queue where job_id=j.id and channel_id=settings.channel_username and state in('sending','unknown') order by created_at desc limit 1;
  if q.id is not null then return jsonb_build_object('queue',to_jsonb(q),'auto_publish',settings.auto_publish,'locked',true);end if;
  select * into q from public.infographic_publish_queue where job_id=j.id and image_url=j.output_url and channel_id=settings.channel_username and (state in('queued','sending','sent','unknown') or state='draft' and created_by=p_actor and job_stamp=j.updated_at and expires_at>now()) order by created_at desc limit 1;
  if q.id is not null then return jsonb_build_object('queue',to_jsonb(q),'auto_publish',settings.auto_publish);end if;
  if length(j.output_caption||E'\n\n📣 @RadinNews| khabarradin.ir')>3900 then return jsonb_build_object('error','caption_too_long');end if;
  insert into public.infographic_publish_queue(job_id,item_id,created_by,channel_id,image_url,caption,title,fingerprint,job_stamp)
  values(j.id,j.item_id,p_actor,settings.channel_username,j.output_url,j.output_caption||E'\n\n📣 @RadinNews| khabarradin.ir',j.extraction->>'title',j.fingerprint,j.updated_at) returning * into q;
  return jsonb_build_object('queue',to_jsonb(q),'auto_publish',settings.auto_publish);
 end if;
 select * into q from public.infographic_publish_queue where id=p_id and (created_by=p_actor or p_owner) for update;
 if q.id is null then return jsonb_build_object('error','queue_item_unavailable');end if;
 if p_action='cancel' then
  if q.state not in('draft','queued') then return jsonb_build_object('error','publication_locked');end if;
  update public.infographic_publish_queue set state='cancelled',updated_at=now() where id=q.id returning * into q;return jsonb_build_object('queue',to_jsonb(q));
 end if;
 if p_action<>'confirm' then return jsonb_build_object('error','invalid_action');end if;
 if q.state<>'draft' then return jsonb_build_object('queue',to_jsonb(q),'reused',true,'auto_publish',(select auto_publish from public.bot_settings where id='main'));end if;
 if q.expires_at<now() then return jsonb_build_object('error','publication_quote_expired');end if;
 select * into j from public.infographic_studio_jobs where id=q.job_id for update;
 if exists(select 1 from public.news_items n where n.id=j.item_id and n.review_status='rejected') then return jsonb_build_object('error','story_rejected');end if;
 if j.state<>'ready' or j.updated_at is distinct from q.job_stamp or j.output_url is distinct from q.image_url or j.fingerprint<>q.fingerprint or public.infographic_studio_source(j.actor_id,j.source_id,j.source_kind) is distinct from j.input_snapshot then return jsonb_build_object('error','source_changed');end if;
 select * into settings from public.bot_settings where id='main' for update;
 if settings.channel_username is distinct from q.channel_id then return jsonb_build_object('error','channel_changed');end if;
 select * into q from public.infographic_publish_queue where job_id=j.id and channel_id=settings.channel_username and state in('sending','unknown') order by created_at desc limit 1;
 if q.id is not null then return jsonb_build_object('queue',to_jsonb(q),'auto_publish',settings.auto_publish,'locked',true,'reused',true);end if;
 select * into q from public.infographic_publish_queue where job_id=j.id and image_url=j.output_url and channel_id=settings.channel_username and state in('queued','sending','sent','unknown') order by created_at desc limit 1;
 if q.id is not null then return jsonb_build_object('queue',to_jsonb(q),'reused',true,'auto_publish',(select auto_publish from public.bot_settings where id='main'));end if;
 select * into q from public.infographic_publish_queue where id=p_id;
 if (select count(*) from public.infographic_publish_queue where state='queued')+(select count(*) from public.news_items where not published and review_status='approved' and scheduled_at is not null)>=coalesce(settings.queue_limit,20) then return jsonb_build_object('error','publication_queue_full');end if;
 gap:=make_interval(mins=>greatest(1,coalesce(settings.schedule_interval_minutes,60)));slot:=date_trunc('minute',now())+gap;
 while exists(select 1 from public.infographic_publish_queue where state='queued' and scheduled_at between slot-gap+interval '1 second' and slot+gap-interval '1 second') or exists(select 1 from public.news_items where not published and review_status='approved' and scheduled_at between slot-gap+interval '1 second' and slot+gap-interval '1 second') loop
  slot:=slot+gap;i:=i+1;if i>1000 then return jsonb_build_object('error','publication_queue_full');end if;
 end loop;
 update public.infographic_publish_queue set state='queued',scheduled_at=slot,confirmed_at=now(),confirmed_as_owner=p_owner,updated_at=now() where id=p_id returning * into q;
 insert into public.bot_activity(item_id,event_type,actor,details) values(q.item_id,'infographic_queue_confirmed','telegram:'||p_actor,jsonb_build_object('queue_id',q.id,'job_id',q.job_id,'scheduled_at',q.scheduled_at));
 return jsonb_build_object('queue',to_jsonb(q),'auto_publish',settings.auto_publish);
end;$$;
create function public.claim_infographic_queue(p_limit integer default 3) returns setof public.infographic_publish_queue language plpgsql security invoker set search_path='' as $$
declare q public.infographic_publish_queue%rowtype;j public.infographic_studio_jobs%rowtype;settings public.bot_settings%rowtype;
begin
 update public.infographic_publish_queue set state='unknown',last_error='delivery_receipt_missing',updated_at=now() where state='sending' and updated_at<now()-interval '5 minutes';
 select * into settings from public.bot_settings where id='main';if not coalesce(settings.auto_publish,false) then return;end if;
 for q in select * from public.infographic_publish_queue where state='queued' and scheduled_at<=now() order by scheduled_at limit least(greatest(p_limit,1),3) for update skip locked loop
  select * into j from public.infographic_studio_jobs where id=q.job_id;
  if exists(select 1 from public.news_items n where n.id=j.item_id and n.review_status='rejected') or j.state<>'ready' or j.output_url is distinct from q.image_url or j.updated_at is distinct from q.job_stamp or j.fingerprint is distinct from q.fingerprint or settings.channel_username is distinct from q.channel_id or not q.confirmed_as_owner and not exists(select 1 from public.telegram_assistants where telegram_user_id=q.created_by and active) or public.infographic_studio_source(j.actor_id,j.source_id,j.source_kind) is distinct from j.input_snapshot then
   update public.infographic_publish_queue set state='failed',last_error='source_or_access_changed',updated_at=now() where id=q.id;continue;
  end if;
  update public.infographic_publish_queue set state='sending',attempt_token=gen_random_uuid(),updated_at=now(),last_error=null where id=q.id returning * into q;return next q;
 end loop;
end;$$;
revoke all on function public.infographic_queue_action(bigint,boolean,text,uuid),public.claim_infographic_queue(integer) from public,anon,authenticated;
grant execute on function public.infographic_queue_action(bigint,boolean,text,uuid),public.claim_infographic_queue(integer) to service_role;
