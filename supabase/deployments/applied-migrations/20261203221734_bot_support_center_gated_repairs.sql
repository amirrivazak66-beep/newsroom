create table public.bot_support_repairs(
 id uuid primary key default gen_random_uuid(),actor_id bigint not null,section text not null,source_id uuid not null,item_id uuid,
 target_actor bigint,operation text not null,source_stamp timestamptz,revision integer,style_revision integer,
 state text not null default 'checked' check(state in('checked','queued','blocked')),
 result_code text not null,created_at timestamptz not null default now(),expires_at timestamptz not null default now()+interval '15 minutes',completed_at timestamptz
);
alter table public.bot_support_repairs enable row level security;
revoke all on public.bot_support_repairs from public,anon,authenticated;
grant select,insert,update on public.bot_support_repairs to service_role;
create policy bot_support_service_only on public.bot_support_repairs for all to service_role using(true) with check(true);
create index bot_support_repairs_actor_time on public.bot_support_repairs(actor_id,created_at desc);

create function public.bot_support_sources(p_actor bigint,p_owner boolean default false)
returns table(section text,source_id uuid,item_id uuid,target_actor bigint,state text,error_code text,stamp timestamptz)
language sql stable security invoker set search_path='' as $$
 select 'video',j.id,j.item_id,j.actor_id,j.state,left(j.error_code,160),j.updated_at from public.video_persian_jobs j where (p_owner or j.actor_id=p_actor) and j.state in('failed','unknown','cancelled','review')
 union all select 'instagram',j.id,j.item_id,j.actor_id,j.state,left(j.error_code,160),j.updated_at from public.instagram_import_jobs j where (p_owner or j.actor_id=p_actor) and j.state in('failed','unknown','cancelled','awaiting_caption')
 union all select 'preview',j.item_id,j.item_id,j.chat_id,j.state,left(j.last_error,160),j.updated_at from public.radin_preview_jobs j where (p_owner or j.chat_id=p_actor) and (j.state='failed' or j.state='processing' and j.locked_at<now()-interval '5 minutes')
 union all select 'media',m.item_id,m.item_id,n.telegram_chat_id,m.state,left(m.error_code,160),m.updated_at from public.media_watermark_jobs m join public.news_items n on n.id=m.item_id where (p_owner or n.telegram_chat_id=p_actor) and m.state in('failed','unknown')
 union all select 'publication',a.id,a.item_id,n.telegram_chat_id,a.state,left(a.error_code,160),a.started_at from public.publication_attempts a join public.news_items n on n.id=a.item_id where (p_owner or n.telegram_chat_id=p_actor) and a.state in('failed','unknown','blocked')
 union all select 'infographic',a.id,a.item_id,n.telegram_chat_id,a.state,left(a.last_error,160),a.updated_at from public.telegram_infographic_publications a join public.news_items n on n.id=a.item_id where (p_owner or n.telegram_chat_id=p_actor) and a.state in('failed','unknown')
 union all select 'other',a.id,a.item_id,n.telegram_chat_id,a.event_type,left(a.event_type,160),a.created_at from public.bot_activity a join public.news_items n on n.id=a.item_id where (p_owner or n.telegram_chat_id=p_actor) and a.event_type like '%failed%' and a.created_at>now()-interval '30 days'
 union all select 'ai',e.id,e.item_id,n.telegram_chat_id,e.status,left(e.task,160),e.created_at from public.ai_usage_events e join public.news_items n on n.id=e.item_id where (p_owner or n.telegram_chat_id=p_actor) and e.status in('failed','unknown') and e.created_at>now()-interval '30 days'
$$;
revoke all on function public.bot_support_sources(bigint,boolean) from public,anon,authenticated;
grant execute on function public.bot_support_sources(bigint,boolean) to service_role;

create function public.bot_support_action(p_actor bigint,p_owner boolean,p_action text,p_section text default null,p_source uuid default null,p_ticket uuid default null)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare s record;n public.news_items%rowtype;v public.video_persian_jobs%rowtype;i public.instagram_import_jobs%rowtype;t public.bot_support_repairs%rowtype;op text:='manual';code text:='technical_review_required';current_state text;
begin
 if p_actor is null or p_actor<=0 or not p_owner and not exists(select 1 from public.telegram_assistants where telegram_user_id=p_actor and active) then return jsonb_build_object('error','access_denied');end if;
 if p_action='list' then return jsonb_build_object('rows',coalesce((select jsonb_agg(to_jsonb(x)) from(select * from public.bot_support_sources(p_actor,p_owner) where p_section is null or section=p_section order by stamp desc limit 15)x),'[]'::jsonb));end if;
 if p_action='history' then return jsonb_build_object('rows',coalesce((select jsonb_agg(to_jsonb(x)) from(select id,section,source_id,state,result_code,created_at,completed_at from public.bot_support_repairs where actor_id=p_actor order by created_at desc limit 10)x),'[]'::jsonb));end if;
 if p_action='check' then
  if (select count(*) from public.bot_support_repairs where actor_id=p_actor and created_at>now()-interval '1 minute')>=20 then return jsonb_build_object('error','support_rate_limit');end if;
  select * into s from public.bot_support_sources(p_actor,p_owner) where section=p_section and source_id=p_source order by stamp desc limit 1;
  if not found then return jsonb_build_object('error','issue_unavailable');end if;
  select * into n from public.news_items where id=s.item_id;
  if s.section='video' then
   select * into v from public.video_persian_jobs where id=s.source_id;
   if v.state='review' then op:='review';code:='preview_ready';
   elsif v.state in('failed','unknown') and v.error_code in('worker_interrupted_no_automatic_retry','video_render_receipt_uncertain') and v.transcript is not null and v.translation is not null and v.output_path is null and v.output_file_id is null and v.source_revision=n.editorial_revision and public.video_persian_source_matches(v,n) then op:='render';code:='render_checkpoint_available';end if;
  elsif s.section='instagram' then
   select * into i from public.instagram_import_jobs where id=s.source_id;
   if i.state in('failed','unknown') and i.run_id~'^[A-Za-z0-9]{10,40}$' and i.item_id is null and coalesce(i.error_code,'') not in('blocked_source_policy','instagram_provider_run_failed') then op:='poll';code:='existing_provider_run_only';end if;
  elsif s.section in('publication','infographic') then code:='check_channel_receipt_no_resend';
  elsif s.section='ai' then code:='check_usage_and_budget_no_rebill';
  elsif s.section='preview' then code:='use_original_design_and_budget_consent';
  elsif s.section='media' then code:='check_media_receipt_no_duplicate_overlay';end if;
  if n.id is not null and (n.published or n.review_status='rejected' or coalesce(n.publication_state,'idle') in('claimed','sending','unknown','sent')) then op:='manual';code:='publication_or_source_locked';end if;
  insert into public.bot_support_repairs(actor_id,section,source_id,item_id,target_actor,operation,source_stamp,revision,style_revision,result_code)
   values(p_actor,s.section,s.source_id,s.item_id,s.target_actor,op,s.stamp,n.editorial_revision,v.style_revision,code) returning * into t;
  return jsonb_build_object('ticket',t.id,'section',s.section,'source_id',s.source_id,'target_actor',s.target_actor,'state',s.state,'error_code',s.error_code,'operation',op,'result_code',code,'owner',p_owner);
 end if;
 select * into t from public.bot_support_repairs where id=p_ticket and actor_id=p_actor for update;
 if not found then return jsonb_build_object('error','ticket_unavailable');end if;
 if p_action='report' then
  if t.section='video' then select state into current_state from public.video_persian_jobs where id=t.source_id;
  elsif t.section='instagram' then select state into current_state from public.instagram_import_jobs where id=t.source_id;
  else select state into current_state from public.bot_support_sources(p_actor,p_owner) where section=t.section and source_id=t.source_id order by stamp desc limit 1;end if;
  return jsonb_build_object('ticket',t.id,'section',t.section,'state',t.state,'current_state',coalesce(current_state,'not_in_error_list'),'result_code',t.result_code,'completed_at',t.completed_at);
 end if;
 if not p_owner then return jsonb_build_object('error','manager_required');end if;
 if p_action='quote' then return jsonb_build_object('ticket',t.id,'operation',t.operation,'result_code',t.result_code,'can_recover',t.state='checked' and t.expires_at>now() and t.operation in('render','poll'),'ai_usd',0,'other_cost','provider_quota_may_apply');end if;
 if p_action<>'recover' then return jsonb_build_object('error','invalid_action');end if;
 if t.state<>'checked' then return jsonb_build_object('ticket',t.id,'state',t.state,'result_code',t.result_code,'already_processed',true);end if;
 if t.expires_at<now() then update public.bot_support_repairs set state='blocked',result_code='ticket_expired',completed_at=now() where id=t.id;return jsonb_build_object('error','ticket_expired');end if;
 if t.operation not in('render','poll') then return jsonb_build_object('error','manual_review_required');end if;
 -- A repair is bound to the exact inspected source, never to a user supplied replacement.
 if t.operation='render' then
  select * into v from public.video_persian_jobs where id=t.source_id for update;
  select * into n from public.news_items where id=v.item_id for update;
  if v.updated_at is distinct from t.source_stamp or v.source_revision is distinct from t.revision or v.style_revision is distinct from t.style_revision or v.actor_id is distinct from t.target_actor
   or v.state not in('failed','unknown') or v.error_code not in('worker_interrupted_no_automatic_retry','video_render_receipt_uncertain') or v.transcript is null or v.translation is null or v.output_path is not null or v.output_file_id is not null
   or n.id is null or n.published or n.review_status='rejected' or coalesce(n.publication_state,'idle') in('claimed','sending','unknown','sent') or n.editorial_revision is distinct from t.revision or not public.video_persian_source_matches(v,n) then update public.bot_support_repairs set state='blocked',result_code='source_changed_recheck',completed_at=now() where id=t.id;return jsonb_build_object('error','source_changed_recheck');end if;
  update public.video_persian_jobs set state='translated',error_code=null,updated_at=now() where id=v.id;
 else
  select * into i from public.instagram_import_jobs where id=t.source_id for update;
  if i.updated_at is distinct from t.source_stamp or i.actor_id is distinct from t.target_actor or i.item_id is not null or i.state not in('failed','unknown') or i.run_id is null or i.run_id!~'^[A-Za-z0-9]{10,40}$' or coalesce(i.error_code,'') in('blocked_source_policy','instagram_provider_run_failed') then update public.bot_support_repairs set state='blocked',result_code='source_changed_recheck',completed_at=now() where id=t.id;return jsonb_build_object('error','source_changed_recheck');end if;
  update public.instagram_import_jobs set state='submitted',error_code=null,updated_at=now() where id=i.id;
 end if;
 update public.bot_support_repairs set state='queued',result_code='recovery_queued',completed_at=now() where id=t.id;
 return jsonb_build_object('ticket',t.id,'state','queued','operation',t.operation,'result_code','recovery_queued');
end;$$;
revoke all on function public.bot_support_action(bigint,boolean,text,text,uuid,uuid) from public,anon,authenticated;
grant execute on function public.bot_support_action(bigint,boolean,text,text,uuid,uuid) to service_role;
