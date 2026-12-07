create table if not exists public.instagram_repeat_decisions (
 actor_id bigint not null check(actor_id>0),
 prompt_msg bigint not null check(prompt_msg>0),
 source_job uuid not null references public.instagram_import_jobs(id),
 choice text not null check(choice in ('yes','no')),
 result jsonb,
 created_at timestamptz not null default now(),
 primary key(actor_id,prompt_msg)
);
alter table public.instagram_repeat_decisions enable row level security;
revoke all on table public.instagram_repeat_decisions from public, anon, authenticated;
grant select,insert,update on table public.instagram_repeat_decisions to service_role;
create or replace function public.decide_instagram_repeat(p_actor bigint,p_prompt bigint,p_source uuid,p_choice text)
returns jsonb language plpgsql set search_path to '' as $$
declare src public.instagram_import_jobs%rowtype;
 decision public.instagram_repeat_decisions%rowtype;
 old_item public.news_items%rowtype;
 new_item public.news_items%rowtype;
 prior public.instagram_poster_jobs%rowtype;
 fresh_job uuid;
 fresh_item uuid;
 fresh_poster uuid;
 snapshot jsonb;
 response jsonb;
begin
 if p_actor is null or p_actor<1 or p_prompt is null or p_prompt<1 or p_source is null or coalesce(p_choice,'') not in ('yes','no') then
  return jsonb_build_object('error','repeat_invalid');
 end if;
 select * into src from public.instagram_import_jobs where id=p_source and actor_id=p_actor;
 if not found then return jsonb_build_object('error','repeat_source_unavailable'); end if;
 insert into public.instagram_repeat_decisions(actor_id,prompt_msg,source_job,choice)
 values(p_actor,p_prompt,p_source,p_choice) on conflict(actor_id,prompt_msg) do nothing;
 select * into decision from public.instagram_repeat_decisions where actor_id=p_actor and prompt_msg=p_prompt for update;
 if decision.source_job<>p_source or decision.choice<>p_choice then return jsonb_build_object('status','already_decided'); end if;
 if decision.result is not null then return decision.result||jsonb_build_object('replayed',true); end if;
 if p_choice='no' then
  response:=jsonb_build_object('status','cancelled');
 elsif src.state<>'complete' or src.item_id is null or (case when jsonb_typeof(src.media)='array' then jsonb_array_length(src.media)<1 else true end) then
  response:=jsonb_build_object('status','original_unavailable','job_id',src.id);
 else
  select * into old_item from public.news_items where id=src.item_id and telegram_chat_id=p_actor and instagram_import_id=src.id;
  if not found or coalesce(length(trim(old_item.original_summary)),0)<12 or coalesce(old_item.original_image_url,old_item.image_url,'') not like 'https://%' then
   response:=jsonb_build_object('status','original_unavailable','job_id',src.id);
  else
   fresh_job:=gen_random_uuid();
   insert into public.instagram_import_jobs(id,actor_id,shortcode,source_url,manual_caption,state,media,post,provider_cost_usd)
   values(fresh_job,p_actor,'_radin_repeat_'||replace(fresh_job::text,'-',''),src.source_url,src.manual_caption,'ready',src.media,src.post,0);
   fresh_item:=public.materialize_instagram_import(fresh_job,coalesce(old_item.original_title,old_item.title),old_item.original_summary,coalesce(old_item.original_image_url,old_item.image_url));
   select * into new_item from public.news_items where id=fresh_item;
   snapshot:=jsonb_build_object('media',src.media,'caption',coalesce(nullif(new_item.rewritten_text,''),new_item.original_summary,new_item.summary,''),'source_caption',src.post->>'caption','title',new_item.title,'source_name',new_item.source_name);
   select * into prior from public.instagram_poster_jobs d where d.actor_id=p_actor and d.item_id=old_item.id and d.output_count=1 and d.input_snapshot=snapshot
    and d.state in ('review','ready','applied') and length(coalesce(d.copy#>>'{persian_localization,slideText,0}',''))>0
    and jsonb_typeof(d.copy->'posters')='array'
    order by d.created_at desc limit 1;
   if found then
    insert into public.instagram_poster_jobs(actor_id,item_id,source_revision,input_snapshot,output_count,cap_usd,fx_toman,state,copy,provider_receipt)
    values(p_actor,fresh_item,new_item.editorial_revision,snapshot,1,prior.cap_usd,prior.fx_toman,'review',prior.copy,jsonb_build_object('repeat_saved_translation_from',prior.id))
    returning id into fresh_poster;
   end if;
   response:=jsonb_build_object('status','draft','item_id',fresh_item,'poster_id',fresh_poster);
  end if;
 end if;
 update public.instagram_repeat_decisions set result=response where actor_id=p_actor and prompt_msg=p_prompt;
 return response;
end;
$$;
revoke execute on function public.decide_instagram_repeat(bigint,bigint,uuid,text) from public,anon,authenticated;
grant execute on function public.decide_instagram_repeat(bigint,bigint,uuid,text) to service_role;