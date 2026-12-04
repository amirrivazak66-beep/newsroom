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
