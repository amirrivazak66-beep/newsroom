-- Applied production migration 20261201203222: instagram_public_media_import_and_album_receipts
-- Historical schema record; do not replay automatically on production.
create table public.instagram_import_settings(id boolean primary key default true check(id),enabled boolean not null default false,max_charge_usd numeric not null default .01 check(max_charge_usd>0 and max_charge_usd<=.05),daily_provider_usd numeric not null default .10 check(daily_provider_usd between 0 and 1),daily_per_actor integer not null default 30,daily_total integer not null default 100);
insert into public.instagram_import_settings(id) values(true);
create table public.instagram_import_jobs(
 id uuid primary key default gen_random_uuid(),actor_id bigint not null,shortcode text not null check(shortcode~'^[A-Za-z0-9_-]{5,64}$'),source_url text not null,
 state text not null default 'queued' check(state in('queued','submitting','submitted','processing','awaiting_caption','ready','complete','failed','unknown','cancelled')),
 run_id text,provider_cost_usd numeric,manual_caption text,post jsonb,media jsonb,item_id uuid references public.news_items(id),caption_prompt_message_id bigint,
 error_code text,created_at timestamptz not null default now(),updated_at timestamptz not null default now(),unique(actor_id,shortcode)
);
create table public.instagram_publication_parts(attempt_id uuid not null references public.publication_attempts(id),part_index integer not null check(part_index between 0 and 20),state text not null check(state in('sending','sent','blocked','unknown')),telegram_message_ids jsonb not null default '[]',primary key(attempt_id,part_index));
alter table public.instagram_import_settings enable row level security;
alter table public.instagram_import_jobs enable row level security;
alter table public.instagram_publication_parts enable row level security;
revoke all on public.instagram_import_settings,public.instagram_import_jobs,public.instagram_publication_parts from public,anon,authenticated;
grant all on public.instagram_import_settings,public.instagram_import_jobs,public.instagram_publication_parts to service_role;
create policy instagram_settings_service on public.instagram_import_settings for all to service_role using(true) with check(true);
create policy instagram_jobs_service on public.instagram_import_jobs for all to service_role using(true) with check(true);
create policy instagram_parts_service on public.instagram_publication_parts for all to service_role using(true) with check(true);
alter table public.news_items add column instagram_import_id uuid references public.instagram_import_jobs(id),add column instagram_media jsonb,add column instagram_mode text check(instagram_mode in('original','poster')),add column instagram_selected_index integer not null default 0;
create function public.enqueue_instagram_import(p_actor bigint,p_shortcode text,p_url text,p_caption text default null) returns jsonb language plpgsql security invoker set search_path='' as $$
declare config public.instagram_import_settings%rowtype;j public.instagram_import_jobs%rowtype;start_at timestamptz;
begin
 if p_actor is null or p_actor<=0 or p_shortcode!~'^[A-Za-z0-9_-]{5,64}$' or p_url<>'https://www.instagram.com/p/'||p_shortcode||'/' then return jsonb_build_object('error','invalid_instagram_url');end if;
 select * into config from public.instagram_import_settings where id=true for update;
 if config.enabled is not true then return jsonb_build_object('error','instagram_not_enabled');end if;
 select * into j from public.instagram_import_jobs where actor_id=p_actor and shortcode=p_shortcode;
 if found then return jsonb_build_object('id',j.id,'state',j.state,'existing',true);end if;
 start_at:=date_trunc('day',now() at time zone 'Asia/Tehran') at time zone 'Asia/Tehran';
 if (select coalesce(sum(coalesce(provider_cost_usd,config.max_charge_usd)),0) from public.instagram_import_jobs where created_at>=start_at)+config.max_charge_usd>config.daily_provider_usd then return jsonb_build_object('error','instagram_provider_daily_budget');end if;
 if (select count(*) from public.instagram_import_jobs where created_at>=start_at and actor_id=p_actor)>=config.daily_per_actor or (select count(*) from public.instagram_import_jobs where created_at>=start_at)>=config.daily_total then return jsonb_build_object('error','instagram_import_daily_limit');end if;
 insert into public.instagram_import_jobs(actor_id,shortcode,source_url,manual_caption) values(p_actor,p_shortcode,p_url,left(p_caption,5000)) returning * into j;
 return jsonb_build_object('id',j.id,'state',j.state,'existing',false);
end;$$;
create function public.materialize_instagram_import(p_job uuid,p_title text,p_body text,p_image text) returns uuid language plpgsql security invoker set search_path='' as $$
declare j public.instagram_import_jobs%rowtype;item uuid;
begin
 select * into j from public.instagram_import_jobs where id=p_job for update;
 if j.item_id is not null then return j.item_id;end if;
 if not found or j.state<>'ready' or j.media is null or coalesce(length(trim(p_title)),0)<3 or coalesce(length(trim(p_body)),0)<12 or p_image!~'^https://' then raise exception 'instagram_import_not_ready';end if;
 insert into public.news_items(title,original_title,summary,original_summary,image_url,source_url,source_type,source_name,pub_date,published,review_status,telegram_chat_id,poster_style,instagram_import_id,instagram_media)
 values(left(p_title,500),left(p_title,500),left(p_body,5000),left(p_body,5000),p_image,'instagram:import/'||j.id,'instagram','@'||(j.post->>'username'),coalesce((j.post->>'published_at')::timestamptz,j.created_at),false,'pending',j.actor_id,'pending',j.id,j.media) returning id into item;
 update public.instagram_import_jobs set item_id=item,state='complete',updated_at=now() where id=j.id;
 insert into public.bot_activity(event_type,item_id,actor,details) values('instagram_imported',item,'telegram:'||j.actor_id,jsonb_build_object('shortcode',j.shortcode,'media_count',jsonb_array_length(j.media),'provider_cost_usd',j.provider_cost_usd));return item;
end;$$;
create function public.invalidate_instagram_version() returns trigger language plpgsql security invoker set search_path='' as $$
begin
 if row(new.instagram_media,new.instagram_mode,new.instagram_selected_index) is distinct from row(old.instagram_media,old.instagram_mode,old.instagram_selected_index) then
  if old.publication_state in('claimed','sending','unknown') then raise exception 'Publication must be reconciled before editing';end if;
  new.editorial_revision:=greatest(new.editorial_revision,old.editorial_revision+1);new.final_payload:=null;new.final_payload_hash:=null;new.approved_revision:=null;new.approved_by:=null;new.approved_at:=null;new.scheduled_at:=null;new.publication_state:='idle';new.publication_retry_at:=null;new.telegram_preview_message_id:=null;
  if new.review_status<>'rejected' then new.review_status:='pending';end if;
 end if;return new;
end;$$;
create trigger news_zz_instagram_invalidation before update on public.news_items for each row execute function public.invalidate_instagram_version();
create function public.instagram_import_report(p_actor bigint default null) returns jsonb language sql stable security invoker set search_path='' as $$
 select jsonb_build_object('requests',count(*),'known_usd',coalesce(sum(provider_cost_usd),0),'unknown',count(*) filter(where provider_cost_usd is null and state<>'queued')) from public.instagram_import_jobs where (p_actor is null or actor_id=p_actor) and created_at>=date_trunc('day',now() at time zone 'Asia/Tehran') at time zone 'Asia/Tehran';
$$;
revoke all on function public.instagram_import_report(bigint) from public,anon,authenticated;
grant execute on function public.instagram_import_report(bigint) to service_role;
revoke all on function public.enqueue_instagram_import(bigint,text,text,text),public.materialize_instagram_import(uuid,text,text,text),public.invalidate_instagram_version() from public,anon,authenticated;
grant execute on function public.enqueue_instagram_import(bigint,text,text,text),public.materialize_instagram_import(uuid,text,text,text),public.invalidate_instagram_version() to service_role;
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types) values('instagram-imports','instagram-imports',false,41943040,array['image/jpeg','image/png','image/webp','video/mp4']);
CREATE OR REPLACE FUNCTION public.seal_editorial_version(p_item_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare n public.news_items%rowtype;p jsonb;h text;body_text text;
begin
 select * into n from public.news_items where id=p_item_id for update;
 if not found then return null;end if;
 if n.final_payload is not null then return jsonb_build_object('revision',n.editorial_revision,'payload',n.final_payload,'trace_id',n.trace_id);end if;
 body_text:=case when n.telegram_caption_edited or n.telegram_translation_language is not null then coalesce(nullif(n.rewritten_text,''),nullif(n.original_summary,''),nullif(n.summary,''),n.title,'') else coalesce(nullif(n.original_summary,''),nullif(n.summary,''),nullif(n.rewritten_text,''),n.title,'') end;
 if n.source_type='telegram' then body_text:=trim(regexp_replace(regexp_replace(body_text,'https?://[^[:space:]<>]+|(?:www\.)?t\.me/[^[:space:]<>]+|telegram\.me/[^[:space:]<>]+','','gi'),'(^|[[:space:]])@[a-z0-9_]+',' ','gi'));end if;
 p:=jsonb_build_object('title',coalesce(nullif(n.rewritten_title,''),n.title),'body',body_text,'category',n.category,'source_name',n.source_name,'source_type',n.source_type,'pub_date',n.pub_date,'graphic_url',coalesce(n.graphic_image_url,''),'original_image_url',coalesce(n.original_image_url,''),'video_file_id',n.video_file_id);
 if n.instagram_media is not null then p:=p||jsonb_build_object('instagram_media',n.instagram_media,'instagram_mode',n.instagram_mode);end if;
 h:=encode(sha256(convert_to(p::text,'UTF8')),'hex');
 insert into public.editorial_versions(item_id,revision,payload,payload_hash) values(n.id,n.editorial_revision,p,h);
 update public.news_items set final_payload=p,final_payload_hash=h where id=n.id;
 return jsonb_build_object('revision',n.editorial_revision,'payload',p,'trace_id',n.trace_id);
end;$function$
;

;

