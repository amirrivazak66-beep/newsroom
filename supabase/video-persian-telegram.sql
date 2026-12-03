-- Generalize source snapshots without modifying existing Instagram jobs or consent.
alter table public.video_persian_jobs add column source_kind text not null default 'instagram' check(source_kind in('instagram','telegram'));
alter table public.news_items add column telegram_subtitle_job_id uuid references public.video_persian_jobs(id);
create function public.video_persian_source_matches(j public.video_persian_jobs,n public.news_items) returns boolean language sql immutable security invoker set search_path='' as $$
 select n.telegram_chat_id=j.actor_id and j.source_file_id is not null and case when j.source_kind='telegram' then n.video_file_id is not distinct from j.source_file_id else n.instagram_media->j.media_index->>'file_id' is not distinct from j.source_file_id end;
$$;
alter function public.enqueue_video_persian(bigint,uuid,integer,boolean) rename to enqueue_instagram_video_persian;
create function public.enqueue_video_persian(p_actor bigint,p_item uuid,p_index integer,p_owner boolean default false) returns jsonb language plpgsql security invoker set search_path='' as $$
declare n public.news_items%rowtype;v public.video_persian_jobs%rowtype;new_id uuid;
begin
 if not p_owner and not exists(select 1 from public.telegram_assistants where telegram_user_id=p_actor and active) then return jsonb_build_object('error','access_denied');end if;
 select * into n from public.news_items where id=p_item and telegram_chat_id=p_actor for update;
 if not found or n.published or n.review_status='rejected' or n.publication_state in('claimed','sending','sent','unknown') then return jsonb_build_object('error','item_unavailable');end if;
 if nullif(n.video_file_id,'') is null or n.instagram_mode='original' then return public.enqueue_instagram_video_persian(p_actor,p_item,p_index,p_owner);end if;
 if p_index is distinct from 0 then return jsonb_build_object('error','video_required');end if;
 if n.telegram_subtitle_job_id is not null then select * into v from public.video_persian_jobs where id=n.telegram_subtitle_job_id and actor_id=p_actor and item_id=n.id and state='applied';if found then return jsonb_build_object('id',v.id,'state',v.state);end if;end if;
 new_id:=gen_random_uuid();
 insert into public.video_persian_jobs(id,item_id,actor_id,source_revision,media_index,source_file_id,source_path,caption_source,source_kind)
 values(new_id,n.id,p_actor,n.editorial_revision,0,n.video_file_id,'tg/'||p_actor||'/'||new_id||'/source.mp4',left(coalesce(n.original_summary,n.summary,''),10000),'telegram') on conflict do nothing;
 select * into v from public.video_persian_jobs where item_id=n.id and media_index=0 and source_revision=n.editorial_revision;
 return jsonb_build_object('id',v.id,'state',v.state);
end;$$;
create or replace function public.claim_video_persian() returns jsonb language plpgsql security invoker set search_path='' as $$
declare j public.video_persian_jobs%rowtype;n public.news_items%rowtype;
begin
 update public.video_persian_jobs set state='unknown',error_code='worker_interrupted_no_automatic_retry',updated_at=now() where state in('transcribing','translating','rendering','delivering') and updated_at<now()-interval '5 minutes';
 select * into j from public.video_persian_jobs where state in('queued','transcribed','translated','rendered') order by created_at for update skip locked limit 1;
 if not found then return null;end if;
 select * into n from public.news_items where id=j.item_id;
 if n.published or n.review_status='rejected' or n.publication_state in('claimed','sending','unknown','sent') or n.editorial_revision<>j.source_revision or not public.video_persian_source_matches(j,n) then update public.video_persian_jobs set state='cancelled',error_code='source_changed',updated_at=now() where id=j.id;return null;end if;
 update public.video_persian_jobs set state=case j.state when 'queued' then 'transcribing' when 'transcribed' then 'translating' when 'translated' then 'rendering' else 'delivering' end,updated_at=now() where id=j.id returning * into j;
 return to_jsonb(j);
end;$$;

create or replace function public.apply_video_persian(p_actor bigint,p_job uuid,p_owner boolean default false) returns jsonb language plpgsql security invoker set search_path='' as $$
declare j public.video_persian_jobs%rowtype;n public.news_items%rowtype;m jsonb;token text;
begin
 if not p_owner and not exists(select 1 from public.telegram_assistants where telegram_user_id=p_actor and active) then return jsonb_build_object('error','access_denied');end if;
 select * into j from public.video_persian_jobs where id=p_job and actor_id=p_actor for update;
 if not found or j.state<>'review' or j.output_file_id is null or length(trim(j.translation->>'headline_fa'))<3 or length(trim(j.translation->>'caption_fa'))<12 then return jsonb_build_object('error','result_unavailable');end if;
 select * into n from public.news_items where id=j.item_id for update;
 if n.published or n.review_status='rejected' or n.publication_state in('claimed','sending','unknown','sent') or n.editorial_revision<>j.source_revision or not public.video_persian_source_matches(j,n) then return jsonb_build_object('error','source_changed');end if;
 m:=((n.instagram_media->j.media_index)-'watermark_version'-'cover')||jsonb_build_object('file_id',j.output_file_id,'subtitle_job_id',j.id);
 token:=substr(replace(gen_random_uuid()::text,'-',''),1,12);
 update public.news_items set video_file_id=case when j.source_kind='telegram' then j.output_file_id else video_file_id end,telegram_subtitle_job_id=case when j.source_kind='telegram' then j.id else telegram_subtitle_job_id end,instagram_media=case when j.source_kind='telegram' then instagram_media else jsonb_set(instagram_media,array[j.media_index::text],m) end,instagram_mode=case when j.source_kind='telegram' then instagram_mode else 'original' end,instagram_selected_index=case when j.source_kind='telegram' then instagram_selected_index else j.media_index end,rewritten_title=j.translation->>'headline_fa',rewritten_text=j.translation->>'caption_fa',telegram_headline_edited=true,telegram_caption_edited=true,telegram_translation_language=null,telegram_generate_graphic=true,poster_style='pending',poster_choice_token=token,graphic_image_url=null,telegram_preview_message_id=null,review_status='pending',scheduled_at=null,pending_graphic_prompt=null,updated_at=now() where id=n.id;
 update public.video_persian_jobs set state='applied',updated_at=now() where id=j.id;
 return jsonb_build_object('ok',true,'item_id',n.id,'token',token);
end;$$;

create or replace function public.set_subtitle_draft(p_actor bigint,p_job uuid,p_revision integer,p_style jsonb,p_edits jsonb,p_preview boolean default false,p_owner boolean default false) returns jsonb language plpgsql security invoker set search_path='' as $$
declare j public.video_persian_jobs%rowtype;n public.news_items%rowtype;v integer;
begin
 if not p_owner and not exists(select 1 from public.telegram_assistants where telegram_user_id=p_actor and active) then return jsonb_build_object('error','access_denied');end if;
 if p_style is null or jsonb_typeof(p_style)<>'object' or (p_style-'color'-'background'-'opacity'-'size'-'font'-'position')<>'{}'::jsonb or not(p_style ?& array['color','background','opacity','size','font','position']) or coalesce(p_style->>'color','')!~'^#[0-9A-Fa-f]{6}$' or coalesce(p_style->>'background','')!~'^#[0-9A-Fa-f]{6}$' or coalesce(p_style->>'opacity','') not in('0','35','65','85') or coalesce(p_style->>'size','') not in('24','32','40') or coalesce(p_style->>'font','') not in('bold','regular') or coalesce(p_style->>'position','') not in('bottom','middle') then return jsonb_build_object('error','invalid_style');end if;
 if p_job is null then
  if not p_owner or p_edits<>'{}'::jsonb or p_preview then return jsonb_build_object('error','owner_only');end if;
  update public.subtitle_style_defaults set style=p_style,revision=revision+1 where id and revision=p_revision returning revision into v;
  return case when found then jsonb_build_object('ok',true,'revision',v) else jsonb_build_object('error','stale') end;
 end if;
 select * into j from public.video_persian_jobs where id=p_job and actor_id=p_actor for update;
 if not found or j.state not in('confirm','review') or j.style_revision<>p_revision then return jsonb_build_object('error','stale_or_locked');end if;
 select * into n from public.news_items where id=j.item_id for update;
 if not found or n.telegram_chat_id<>p_actor or n.published or n.review_status='rejected' or n.publication_state in('claimed','sending','sent','unknown') or n.editorial_revision<>j.source_revision or not public.video_persian_source_matches(j,n) then return jsonb_build_object('error','item_locked');end if;
 if p_edits is null or jsonb_typeof(p_edits)<>'object' or (p_edits-'lines'-'segments')<>'{}'::jsonb or octet_length(p_edits::text)>100000 then return jsonb_build_object('error','invalid_edits');end if;
 if p_edits<>'{}'::jsonb and (j.translation is null or jsonb_typeof(p_edits->'lines') is distinct from 'array' or jsonb_typeof(p_edits->'segments') is distinct from 'array' or jsonb_array_length(p_edits->'lines')<>jsonb_array_length(j.transcript->'segments') or jsonb_array_length(p_edits->'segments')<>jsonb_array_length(j.transcript->'segments')) then return jsonb_build_object('error','invalid_edits');end if;
 if p_preview and (j.state<>'review' or not(j.transcript ? 'segments') or not(j.translation ? 'lines_fa')) then return jsonb_build_object('error','preview_unavailable');end if;
 if p_preview and (select count(*) from public.subtitle_preview_requests where actor_id=p_actor and created_at>=now()-interval '24 hours')>=10 then return jsonb_build_object('error','preview_limit');end if;
 v:=j.style_revision+case when j.subtitle_style is distinct from p_style or j.subtitle_edits is distinct from p_edits then 1 else 0 end;
 if p_preview and v=j.rendered_style_revision then return jsonb_build_object('ok',true,'cached',true,'revision',v);end if;
 if p_preview then insert into public.subtitle_preview_requests(actor_id,job_id) values(p_actor,p_job);end if;
 update public.video_persian_jobs set subtitle_style=p_style,subtitle_edits=p_edits,style_revision=v,state=case when p_preview then 'translated' else state end,output_path=case when p_preview then null else output_path end,output_file_id=case when p_preview then null else output_file_id end,error_code=null,updated_at=now() where id=j.id;
 return jsonb_build_object('ok',true,'revision',v);
end;$$;

create or replace function public.extend_video_persian_duration(p_actor bigint,p_job uuid,p_owner boolean default false) returns boolean language plpgsql security invoker set search_path='' as $$
declare j public.video_persian_jobs%rowtype;n public.news_items%rowtype;
begin
 if not p_owner and not exists(select 1 from public.telegram_assistants where telegram_user_id=p_actor and active) then return false;end if;
 select * into j from public.video_persian_jobs where id=p_job and actor_id=p_actor for update;
 if not found or j.state<>'failed' or j.error_code<>'video_duration_limit_90_seconds' or j.transcript is not null or j.output_file_id is not null then return false;end if;
 select * into n from public.news_items where id=j.item_id for update;
 if not found or n.telegram_chat_id<>p_actor or n.published or n.review_status='rejected' or n.publication_state in('claimed','sending','sent','unknown') or n.editorial_revision<>j.source_revision or not public.video_persian_source_matches(j,n) then return false;end if;
 update public.video_persian_jobs set max_duration_seconds=180,state='confirm',error_code=null,updated_at=now() where id=j.id;
 return true;
end;$$;
revoke all on function public.video_persian_source_matches(public.video_persian_jobs,public.news_items),public.enqueue_video_persian(bigint,uuid,integer,boolean) from public,anon,authenticated;
grant execute on function public.video_persian_source_matches(public.video_persian_jobs,public.news_items),public.enqueue_video_persian(bigint,uuid,integer,boolean) to service_role;
