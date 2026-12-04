alter table public.news_items add column manual_schedule boolean not null default false,
 add column manual_schedule_revision integer not null default 0;
create table public.manual_schedule_prompts(
 id uuid primary key default gen_random_uuid(),actor_id bigint not null,chat_id bigint not null,item_id uuid not null references public.news_items(id),target_actor bigint not null,display_title text not null default '',
 revision integer not null,schedule_revision integer not null,operation text not null check(operation in('set','cancel')),
 prompt_message_id bigint,candidate_at timestamptz,expires_at timestamptz not null default now()+interval '10 minutes',consumed boolean not null default false,result_at timestamptz,
 created_at timestamptz not null default now(),unique(actor_id,chat_id,prompt_message_id)
);
alter table public.manual_schedule_prompts enable row level security;
revoke all on public.manual_schedule_prompts from public,anon,authenticated;
grant select,insert,update on public.manual_schedule_prompts to service_role;
create policy manual_schedule_service on public.manual_schedule_prompts for all to service_role using(true) with check(true);
create index manual_schedule_actor_created on public.manual_schedule_prompts(actor_id,created_at desc);

create function public.commit_manual_news_schedule(p_actor bigint,p_owner boolean,p_prompt uuid) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare p public.manual_schedule_prompts%rowtype;n public.news_items%rowtype;enabled boolean;
begin
 if not p_owner and not exists(select 1 from public.telegram_assistants where telegram_user_id=p_actor and active) then return jsonb_build_object('error','access_denied');end if;
 perform pg_catalog.pg_advisory_xact_lock(728194207);
 select * into p from public.manual_schedule_prompts where id=p_prompt and actor_id=p_actor and chat_id=p_actor for update;
 if not found then return jsonb_build_object('error','prompt_unavailable');end if;
 if p.consumed then return jsonb_build_object('ok',true,'already',true,'scheduled_at',p.result_at,'cancelled',p.operation='cancel','title',p.display_title);end if;
 if p.expires_at<now() then return jsonb_build_object('error','prompt_expired');end if;
 select * into n from public.news_items where id=p.item_id for update;
 if not found or n.telegram_chat_id is distinct from p.target_actor or not p_owner and n.telegram_chat_id<>p_actor then return jsonb_build_object('error','access_denied');end if;
 if n.editorial_revision<>p.revision or n.manual_schedule_revision<>p.schedule_revision then return jsonb_build_object('error','stale_schedule');end if;
 if n.published or n.telegram_message_id is not null or n.review_status='rejected' or n.publication_state<>'idle' then return jsonb_build_object('error','publication_locked');end if;
 if n.scheduled_at is not null and n.scheduled_at>now()-interval '2 minutes' and n.scheduled_at<=now()+interval '2 minutes' then return jsonb_build_object('error','near_due_locked');end if;
 if p.operation='set' then
  if p.candidate_at is null or p.candidate_at<now()+interval '2 minutes' or p.candidate_at>now()+interval '90 days' or p.candidate_at<>date_trunc('minute',p.candidate_at) then return jsonb_build_object('error','invalid_time');end if;
  if n.expires_at is not null and p.candidate_at>=n.expires_at then return jsonb_build_object('error','story_expires_before_schedule');end if;
  if n.telegram_preview_message_id is null or coalesce(n.graphic_image_url,'')!~'^https://' then return jsonb_build_object('error','preview_required');end if;
  if exists(select 1 from public.news_items where id<>n.id and not published and scheduled_at=p.candidate_at and publication_state in('idle','claimed','sending','unknown')) then return jsonb_build_object('error','time_occupied');end if;
  if not public.approve_editorial_revision(n.id,p.revision,'telegram:'||p_actor) then return jsonb_build_object('error','approval_failed');end if;
  update public.news_items set scheduled_at=p.candidate_at,manual_schedule=true,manual_schedule_revision=manual_schedule_revision+1,updated_at=now() where id=n.id;
 else
  update public.news_items set scheduled_at=null,manual_schedule=true,manual_schedule_revision=manual_schedule_revision+1,review_status='pending',updated_at=now() where id=n.id;
 end if;
 update public.manual_schedule_prompts set consumed=true,result_at=case when p.operation='set' then p.candidate_at else null end where id=p.id;
 insert into public.bot_activity(event_type,item_id,actor,details) values(case when p.operation='set' then 'manual_scheduled' else 'manual_schedule_cancelled' end,n.id,'telegram:'||p_actor,jsonb_build_object('scheduled_at',p.candidate_at,'timezone','Asia/Tehran','revision',p.revision));
 select auto_publish into enabled from public.bot_settings where id='main';
 return jsonb_build_object('ok',true,'item_id',n.id,'scheduled_at',case when p.operation='set' then p.candidate_at else null end,'cancelled',p.operation='cancel','enabled',coalesce(enabled,false),'title',p.display_title);
end;$$;
revoke all on function public.commit_manual_news_schedule(bigint,boolean,uuid) from public,anon,authenticated;
grant execute on function public.commit_manual_news_schedule(bigint,boolean,uuid) to service_role;

CREATE OR REPLACE FUNCTION public.fill_radin_publish_queue(p_admin_chat_ids bigint[])
 RETURNS integer
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare settings public.bot_settings%rowtype; slots integer; scheduled_count integer:=0;
  cursor_time timestamptz; item record; step_minutes integer; position integer:=0;
  old_slots timestamptz[]; selected_ids uuid[]:='{}'; next_time timestamptz;
  protected_before timestamptz:=now()+interval '2 minutes';
begin
  perform pg_catalog.pg_advisory_xact_lock(728194207);
  select * into settings from public.bot_settings where id='main' for update;
  if not found or settings.auto_publish is not true then return 0; end if;
  step_minutes:=greatest(5,least(coalesce(settings.schedule_interval_minutes,60),1440));
  -- Freeze near-due/publishing stories. Reuse future time slots so refills do
  -- not keep postponing publication, while newest receipts take the first slot.
  perform 1 from public.news_items where manual_schedule=false and not published and telegram_message_id is null and publication_state='idle' and review_status='approved'
    and scheduled_at>protected_before and source_type in ('telegram','website','instagram')
    and telegram_chat_id=any(p_admin_chat_ids) for update;
  select array_agg(scheduled_at order by scheduled_at,id) into old_slots from public.news_items
    where manual_schedule=false and not published and telegram_message_id is null and publication_state='idle' and review_status='approved' and scheduled_at>protected_before
      and source_type in ('telegram','website','instagram') and telegram_chat_id=any(p_admin_chat_ids);
  select greatest(0,least(coalesce(settings.queue_limit,10),50)-count(*)),greatest(now(),coalesce(max(scheduled_at) filter(where not manual_schedule),now()))
    into slots,cursor_time from public.news_items
    where not published and telegram_message_id is null and publication_state in ('idle','claimed','sending','unknown') and scheduled_at is not null and review_status in ('approved','publishing')
      and not (manual_schedule=false and review_status='approved' and scheduled_at>protected_before
        and source_type in ('telegram','website','instagram') and telegram_chat_id=any(p_admin_chat_ids));
  for item in select id,coalesce(nullif(rewritten_title,''),title) as title,scheduled_at from public.news_items
    where manual_schedule=false and not published and telegram_message_id is null and publication_state='idle' and source_type in ('telegram','website','instagram')
      and telegram_chat_id=any(p_admin_chat_ids)
      and ((review_status='pending' and scheduled_at is null) or (review_status='approved' and scheduled_at>protected_before))
      and graphic_image_url~'^https?://' and original_image_url~'^https?://'
      and telegram_preview_message_id is not null
      and (source_type<>'telegram' or length(trim(coalesce(rewritten_title,'')))>0)
    order by coalesce((select max(a.created_at) from public.bot_activity a where a.item_id=news_items.id and a.event_type='received'),created_at) desc,id desc limit slots for update skip locked
  loop
    perform public.seal_editorial_version(item.id);
    if not public.editorial_policy_allows(item.id) then continue; end if;
    position:=position+1;
    next_time:=case when old_slots[position]>cursor_time then old_slots[position] else cursor_time+make_interval(mins=>step_minutes) end;
    next_time:=date_trunc('minute',next_time);
    while exists(select 1 from public.news_items m where m.manual_schedule and not m.published and m.scheduled_at=next_time) loop next_time:=next_time+make_interval(mins=>step_minutes);end loop;
    cursor_time:=next_time;
    selected_ids:=array_append(selected_ids,item.id);
    if item.scheduled_at is distinct from next_time then
      update public.news_items set scheduled_at=next_time,review_status='approved',updated_at=now() where id=item.id;
      if item.scheduled_at is null then
        insert into public.bot_activity(event_type,item_id,actor,details) values('scheduled',item.id,'bot_queue',jsonb_build_object('title',item.title,'scheduled_at',next_time,'source','bot_queue'));
        scheduled_count:=scheduled_count+1;
      end if;
    end if;
  end loop;
  -- Older stories stay available for a later refill when the configured queue
  -- capacity is full; they are not deleted, published, or rejected.
  update public.news_items set scheduled_at=null,review_status='pending',updated_at=now()
    where manual_schedule=false and not published and telegram_message_id is null and publication_state='idle' and review_status='approved' and scheduled_at>protected_before
      and source_type in ('telegram','website','instagram') and telegram_chat_id=any(p_admin_chat_ids)
      and not (id=any(selected_ids));
  return scheduled_count;
end;
$function$
;
REVOKE ALL ON FUNCTION public.fill_radin_publish_queue(bigint[]) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.fill_radin_publish_queue(bigint[]) TO service_role;

