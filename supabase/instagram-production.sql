alter table public.news_items add column instagram_processing_choice text not null default 'legacy'
 check(instagram_processing_choice in('legacy','direct','watermark','poster'));
create table public.instagram_poster_jobs(
 id uuid primary key default gen_random_uuid(),actor_id bigint not null,item_id uuid not null references public.news_items(id),
 source_revision integer not null,input_snapshot jsonb not null,output_count integer not null check(output_count between 1 and 10),
 cap_usd numeric not null,fx_toman numeric not null,state text not null default 'quoted'
 check(state in('quoted','reading','review','rendering','ready','applied','failed','unknown')),
 render_phase text,render_index integer not null default 0,copy jsonb,provider_receipt jsonb,outputs jsonb not null default '[]',error_code text,
 expires_at timestamptz not null default now()+interval '15 minutes',created_at timestamptz not null default now(),updated_at timestamptz not null default now()
);
alter table public.instagram_poster_jobs enable row level security;
revoke all on public.instagram_poster_jobs from public,anon,authenticated;
grant select,insert,update on public.instagram_poster_jobs to service_role;
create policy instagram_poster_service_only on public.instagram_poster_jobs for all to service_role using(true) with check(true);
create index instagram_poster_actor_time on public.instagram_poster_jobs(actor_id,created_at desc);

create function public.instagram_production_action(p_actor bigint,p_action text,p_id uuid,p_count integer default 1,p_owner boolean default false)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare n public.news_items%rowtype;j public.instagram_import_jobs%rowtype;d public.instagram_poster_jobs%rowtype;snapshot jsonb;rate numeric;count_media integer;
begin
 if not p_owner and p_actor not in(269401462,9129058355) and not exists(select 1 from public.telegram_assistants where telegram_user_id=p_actor and active) then return jsonb_build_object('error','access_denied');end if;
 if p_action in('status','read','render','apply') then
  select * into d from public.instagram_poster_jobs where id=p_id and actor_id=p_actor for update;
  if not found then return jsonb_build_object('error','job_unavailable');end if;
  select * into n from public.news_items where id=d.item_id and telegram_chat_id=p_actor for update;
 else select * into n from public.news_items where id=p_id and telegram_chat_id=p_actor for update;end if;
 if n.id is null or n.published or n.review_status='rejected' or n.publication_state<>'idle' or n.instagram_import_id is null or n.scheduled_at is not null then return jsonb_build_object('error','story_locked');end if;
 select * into j from public.instagram_import_jobs where id=n.instagram_import_id and actor_id=p_actor and item_id=n.id and state='complete';
 if not found or jsonb_array_length(j.media)<1 then return jsonb_build_object('error','source_unavailable');end if;
 if d.state='applied' and p_action in('apply','status') and n.instagram_processing_choice='poster' and n.instagram_media=d.outputs then return jsonb_build_object('item_id',n.id,'job',to_jsonb(d),'reused',true);end if;
 snapshot:=jsonb_build_object('media',j.media,'caption',coalesce(nullif(n.rewritten_text,''),n.original_summary,n.summary,''),'source_caption',j.post->>'caption','title',n.title,'source_name',n.source_name);
 if d.id is not null and (d.source_revision<>n.editorial_revision or d.input_snapshot<>snapshot) then return jsonb_build_object('error','source_changed');end if;
 if p_action='status' then
  if d.state in('reading','rendering') and d.updated_at<now()-interval '5 minutes' then
   update public.instagram_poster_jobs set state=case when d.state='rendering' and d.render_phase in('preparing','rasterizing','storing','checkpointed') then 'failed' else 'unknown' end,error_code=case when d.state='rendering' and d.render_phase in('preparing','rasterizing','storing','checkpointed') then 'poster_render_interrupted_safe_resume' else 'worker_interrupted_no_automatic_retry' end,updated_at=now() where id=d.id returning * into d;
  end if;
  return jsonb_build_object('job',to_jsonb(d));
 end if;
 if p_action in('direct','watermark') then
  update public.news_items set instagram_processing_choice=p_action,instagram_mode='original',instagram_media=j.media,
   instagram_selected_index=0,video_file_id=null,telegram_subtitle_job_id=null,telegram_generate_graphic=false,poster_style='economic',
   graphic_image_url=coalesce(original_image_url,image_url),telegram_preview_message_id=null,graphic_quality_status='not_checked',
   final_payload=null,final_payload_hash=null,approved_revision=null,approved_by=null,approved_at=null,review_status='pending',
   editorial_revision=editorial_revision+1 where id=n.id;
  insert into public.bot_activity(event_type,item_id,actor,details) values('instagram_production_choice',n.id,'telegram:'||p_actor,jsonb_build_object('choice',p_action,'publication',false));
  return jsonb_build_object('item_id',n.id,'choice',p_action);
 end if;
 if p_action='quote' then
  count_media:=jsonb_array_length(j.media);
  if count_media>10 or p_count not in(1,count_media) then return jsonb_build_object('error','poster_max_10');end if;
  if exists(select 1 from jsonb_array_elements(j.media) m where m->>'type'='video' and nullif(m->>'thumbnail_path','') is null) then return jsonb_build_object('error','poster_thumbnail_required');end if;
  select fx_toman into rate from public.ai_cost_settings where id=true;
  if rate is null then return jsonb_build_object('error','exchange_rate_unavailable');end if;
  select * into d from public.instagram_poster_jobs where actor_id=p_actor and item_id=n.id and source_revision=n.editorial_revision and input_snapshot=snapshot and output_count=p_count and state in('quoted','reading','review','rendering','ready','unknown') and (state<>'quoted' or expires_at>now()) order by created_at desc limit 1;
  if d.id is null then insert into public.instagram_poster_jobs(actor_id,item_id,source_revision,input_snapshot,output_count,cap_usd,fx_toman)
   values(p_actor,n.id,n.editorial_revision,snapshot,p_count,0.02+0.003*count_media,rate) returning * into d;end if;
  return jsonb_build_object('job',to_jsonb(d));
 end if;
 if p_action in('read','render') then
  if (p_action='read' and d.state<>'quoted') or (p_action='render' and not (d.state='review' or (d.state='failed' and d.copy is not null))) then return jsonb_build_object('job',to_jsonb(d),'reused',true);end if;
  if p_action='read' and d.expires_at<now() then return jsonb_build_object('error','quote_expired');end if;
  update public.instagram_poster_jobs set state=case when p_action='read' then 'reading' else 'rendering' end,render_phase=case when p_action='render' then 'preparing' else render_phase end,render_index=jsonb_array_length(outputs),updated_at=now() where id=d.id returning * into d;
  return jsonb_build_object('job',to_jsonb(d),'execute',p_action);
 end if;
 if p_action='apply' then
  if d.state='applied' then return jsonb_build_object('item_id',n.id,'reused',true);end if;
  if d.state<>'ready' or jsonb_array_length(d.outputs)<>d.output_count then return jsonb_build_object('error','poster_not_ready');end if;
  if exists(select 1 from jsonb_array_elements(d.outputs) m where m->>'type' is distinct from 'photo' or coalesce(m->>'file_id','')!~'^[A-Za-z0-9_-]+$' or length(coalesce(m->>'file_id','')) not between 10 and 512 or coalesce(m->>'url','') not like 'https://%/storage/v1/object/public/radin-graphics/instagram-posters/'||n.id||'/'||d.id||'/%') then return jsonb_build_object('error','poster_receipt_invalid');end if;
  update public.news_items set instagram_processing_choice='poster',instagram_mode='original',instagram_media=d.outputs,
   instagram_selected_index=0,graphic_image_url=d.outputs->0->>'url',original_image_url=d.outputs->0->>'url',
   video_file_id=null,telegram_subtitle_job_id=null,telegram_generate_graphic=false,poster_style='economic',graphic_quality_status='not_checked',
   rewritten_title=d.copy->'posters'->0->>'headline',rewritten_text=d.copy->>'caption',telegram_caption_edited=true,
   telegram_preview_message_id=null,final_payload=null,final_payload_hash=null,approved_revision=null,approved_by=null,approved_at=null,
   review_status='pending',editorial_revision=editorial_revision+1 where id=n.id;
  update public.instagram_poster_jobs set state='applied',updated_at=now() where id=d.id;
  return jsonb_build_object('item_id',n.id,'publication',false);
 end if;
 return jsonb_build_object('error','invalid_action');
end;$$;
revoke all on function public.instagram_production_action(bigint,text,uuid,integer,boolean) from public,anon,authenticated;
grant execute on function public.instagram_production_action(bigint,text,uuid,integer,boolean) to service_role;

insert into public.ai_cost_rates(task,label,unit_usd) values('instagram_poster_read_and_copy','خواندن تصویر و کپشن و بازتولید پوستر',null) on conflict(task) do update set label=excluded.label;
