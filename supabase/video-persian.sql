create table public.video_persian_jobs(
 id uuid primary key default gen_random_uuid(),item_id uuid not null references public.news_items(id),actor_id bigint not null,
 source_revision integer not null,media_index integer not null check(media_index between 0 and 19),source_file_id text not null,source_path text not null,caption_source text not null default '',
 state text not null default 'confirm' check(state in('confirm','queued','transcribing','transcribed','translating','translated','rendering','rendered','delivering','review','applied','failed','unknown','cancelled')),
 transcript jsonb,translation jsonb,duration numeric,output_path text,output_file_id text,error_code text,created_at timestamptz not null default now(),updated_at timestamptz not null default now(),
 unique(item_id,media_index,source_revision)
);
alter table public.video_persian_jobs enable row level security;
revoke all on public.video_persian_jobs from public,anon,authenticated;
grant select,insert,update on public.video_persian_jobs to service_role;
create policy "Video Persian service only" on public.video_persian_jobs for all to service_role using(true) with check(true);
create function public.enqueue_video_persian(p_actor bigint,p_item uuid,p_index integer,p_owner boolean default false) returns jsonb language plpgsql security invoker set search_path='' as $$
declare n public.news_items%rowtype;j public.instagram_import_jobs%rowtype;v public.video_persian_jobs%rowtype;m jsonb;
begin
 if not p_owner and not exists(select 1 from public.telegram_assistants where telegram_user_id=p_actor and active) then return jsonb_build_object('error','access_denied');end if;
 select * into n from public.news_items where id=p_item and telegram_chat_id=p_actor for update;
 if not found or n.published or n.review_status='rejected' or n.publication_state in('claimed','sending','sent','unknown') then return jsonb_build_object('error','item_unavailable');end if;
 if p_index is null or p_index<0 or p_index>=jsonb_array_length(n.instagram_media) or n.instagram_media->p_index->>'type'<>'video' then return jsonb_build_object('error','video_required');end if;
 if coalesce(n.instagram_media->p_index->>'subtitle_job_id','')~'^[a-f0-9-]{36}$' then select * into v from public.video_persian_jobs where id=(n.instagram_media->p_index->>'subtitle_job_id')::uuid and actor_id=p_actor and item_id=n.id and state='applied';if found then return jsonb_build_object('id',v.id,'state',v.state);end if;end if;
 select * into j from public.instagram_import_jobs where id=n.instagram_import_id and actor_id=p_actor and item_id=n.id;
 m:=j.media->p_index;
 if m is null or m->>'type'<>'video' or position('ig/'||p_actor||'/'||j.id||'/' in m->>'storage_path')<>1 then return jsonb_build_object('error','source_unavailable');end if;
 insert into public.video_persian_jobs(item_id,actor_id,source_revision,media_index,source_file_id,source_path,caption_source)
 values(n.id,p_actor,n.editorial_revision,p_index,n.instagram_media->p_index->>'file_id',m->>'storage_path',left(coalesce(j.post->>'caption',n.original_summary,n.summary,''),10000)) on conflict do nothing;
 select * into v from public.video_persian_jobs where item_id=n.id and media_index=p_index and source_revision=n.editorial_revision;
 return jsonb_build_object('id',v.id,'state',v.state);
end;$$;
create function public.confirm_video_persian(p_actor bigint,p_job uuid,p_owner boolean default false) returns boolean language plpgsql security invoker set search_path='' as $$
begin
 if not p_owner and not exists(select 1 from public.telegram_assistants where telegram_user_id=p_actor and active) then return false;end if;
 update public.video_persian_jobs set state='queued',updated_at=now() where id=p_job and actor_id=p_actor and state='confirm';return found;
end;$$;
create function public.claim_video_persian() returns jsonb language plpgsql security invoker set search_path='' as $$
declare j public.video_persian_jobs%rowtype;n public.news_items%rowtype;
begin
 update public.video_persian_jobs set state='unknown',error_code='worker_interrupted_no_automatic_retry',updated_at=now() where state in('transcribing','translating','rendering','delivering') and updated_at<now()-interval '5 minutes';
 select * into j from public.video_persian_jobs where state in('queued','transcribed','translated','rendered') order by created_at for update skip locked limit 1;
 if not found then return null;end if;
 select * into n from public.news_items where id=j.item_id;
 if n.published or n.review_status='rejected' or n.publication_state in('claimed','sending','unknown','sent') or n.editorial_revision<>j.source_revision or n.instagram_media->j.media_index->>'file_id' is distinct from j.source_file_id then update public.video_persian_jobs set state='cancelled',error_code='source_changed',updated_at=now() where id=j.id;return null;end if;
 update public.video_persian_jobs set state=case j.state when 'queued' then 'transcribing' when 'transcribed' then 'translating' when 'translated' then 'rendering' else 'delivering' end,updated_at=now() where id=j.id returning * into j;
 return to_jsonb(j);
end;$$;
create function public.apply_video_persian(p_actor bigint,p_job uuid,p_owner boolean default false) returns jsonb language plpgsql security invoker set search_path='' as $$
declare j public.video_persian_jobs%rowtype;n public.news_items%rowtype;m jsonb;token text;
begin
 if not p_owner and not exists(select 1 from public.telegram_assistants where telegram_user_id=p_actor and active) then return jsonb_build_object('error','access_denied');end if;
 select * into j from public.video_persian_jobs where id=p_job and actor_id=p_actor for update;
 if not found or j.state<>'review' or j.output_file_id is null or length(trim(j.translation->>'headline_fa'))<3 or length(trim(j.translation->>'caption_fa'))<12 then return jsonb_build_object('error','result_unavailable');end if;
 select * into n from public.news_items where id=j.item_id for update;
 if n.published or n.review_status='rejected' or n.publication_state in('claimed','sending','unknown','sent') or n.editorial_revision<>j.source_revision or n.instagram_media->j.media_index->>'file_id' is distinct from j.source_file_id then return jsonb_build_object('error','source_changed');end if;
 m:=((n.instagram_media->j.media_index)-'watermark_version'-'cover')||jsonb_build_object('file_id',j.output_file_id,'subtitle_job_id',j.id);
 token:=substr(replace(gen_random_uuid()::text,'-',''),1,12);
 update public.news_items set instagram_media=jsonb_set(instagram_media,array[j.media_index::text],m),instagram_mode='original',instagram_selected_index=j.media_index,rewritten_title=j.translation->>'headline_fa',rewritten_text=j.translation->>'caption_fa',telegram_headline_edited=true,telegram_caption_edited=true,telegram_translation_language=null,telegram_generate_graphic=true,poster_style='pending',poster_choice_token=token,graphic_image_url=null,telegram_preview_message_id=null,review_status='pending',scheduled_at=null,pending_graphic_prompt=null,updated_at=now() where id=n.id;
 update public.video_persian_jobs set state='applied',updated_at=now() where id=j.id;
 return jsonb_build_object('ok',true,'item_id',n.id,'token',token);
end;$$;
revoke all on function public.enqueue_video_persian(bigint,uuid,integer,boolean),public.confirm_video_persian(bigint,uuid,boolean),public.claim_video_persian(),public.apply_video_persian(bigint,uuid,boolean) from public,anon,authenticated;
grant execute on function public.enqueue_video_persian(bigint,uuid,integer,boolean),public.confirm_video_persian(bigint,uuid,boolean),public.claim_video_persian(),public.apply_video_persian(bigint,uuid,boolean) to service_role;
