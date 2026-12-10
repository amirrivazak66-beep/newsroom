-- Reused Instagram media may still live beneath the original import job's
-- private storage path. Accept it only when that source job belongs to the
-- same Telegram actor and its own media manifest references the exact video.
create or replace function public.enqueue_instagram_video_persian(
  p_actor bigint,
  p_item uuid,
  p_index integer,
  p_owner boolean default false
) returns jsonb
language plpgsql
security invoker
set search_path=''
as $$
declare
  n public.news_items%rowtype;
  j public.instagram_import_jobs%rowtype;
  v public.video_persian_jobs%rowtype;
  m jsonb;
  source_path text;
begin
  if not p_owner and not exists (
    select 1 from public.telegram_assistants
    where telegram_user_id=p_actor and active
  ) then
    return jsonb_build_object('error','access_denied');
  end if;

  select * into n from public.news_items
  where id=p_item and telegram_chat_id=p_actor
  for update;
  if not found or n.published or n.review_status='rejected'
    or n.publication_state in('claimed','sending','sent','unknown') then
    return jsonb_build_object('error','item_unavailable');
  end if;

  if p_index is null or p_index<0
    or p_index>=jsonb_array_length(n.instagram_media)
    or n.instagram_media->p_index->>'type'<>'video' then
    return jsonb_build_object('error','video_required');
  end if;

  if coalesce(n.instagram_media->p_index->>'subtitle_job_id','') ~ '^[a-f0-9-]{36}$' then
    select * into v from public.video_persian_jobs
    where id=(n.instagram_media->p_index->>'subtitle_job_id')::uuid
      and actor_id=p_actor and item_id=n.id and state='applied';
    if found then return jsonb_build_object('id',v.id,'state',v.state); end if;
  end if;

  select * into j from public.instagram_import_jobs
  where id=n.instagram_import_id and actor_id=p_actor and item_id=n.id;
  m:=j.media->p_index;
  source_path:=m->>'storage_path';

  if m is null or m->>'type'<>'video'
    or source_path !~ ('^ig/'||p_actor::text||'/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9]+([_-][a-zA-Z0-9_-]+)?\.(mp4|mov|m4v|webm)$')
    or not exists (
      select 1 from public.instagram_import_jobs as source_job
      where source_job.id::text=split_part(source_path,'/',3)
        and source_job.actor_id=p_actor
        and exists (
          select 1 from jsonb_array_elements(coalesce(source_job.media,'[]'::jsonb)) as owned_media
          where owned_media->>'type'='video'
            and owned_media->>'storage_path'=source_path
        )
    ) then
    return jsonb_build_object('error','source_unavailable');
  end if;

  insert into public.video_persian_jobs(
    item_id,actor_id,source_revision,media_index,source_file_id,source_path,caption_source
  ) values (
    n.id,p_actor,n.editorial_revision,p_index,
    n.instagram_media->p_index->>'file_id',source_path,
    left(coalesce(j.post->>'caption',n.original_summary,n.summary,''),10000)
  ) on conflict do nothing;

  select * into v from public.video_persian_jobs
  where item_id=n.id and media_index=p_index and source_revision=n.editorial_revision;
  return jsonb_build_object('id',v.id,'state',v.state);
end;
$$;

