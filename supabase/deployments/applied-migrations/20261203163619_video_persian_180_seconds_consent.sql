-- Existing consent stays at 90 seconds / $0.02. New requests use 180 seconds / $0.03.
alter table public.video_persian_jobs add column max_duration_seconds integer not null default 90 check(max_duration_seconds in(90,180));
alter table public.video_persian_jobs alter column max_duration_seconds set default 180;
create function public.extend_video_persian_duration(p_actor bigint,p_job uuid,p_owner boolean default false) returns boolean language plpgsql security invoker set search_path='' as $$
declare j public.video_persian_jobs%rowtype;n public.news_items%rowtype;
begin
 if not p_owner and not exists(select 1 from public.telegram_assistants where telegram_user_id=p_actor and active) then return false;end if;
 select * into j from public.video_persian_jobs where id=p_job and actor_id=p_actor for update;
 if not found or j.state<>'failed' or j.error_code<>'video_duration_limit_90_seconds' or j.transcript is not null or j.output_file_id is not null then return false;end if;
 select * into n from public.news_items where id=j.item_id for update;
 if not found or n.telegram_chat_id<>p_actor or n.published or n.review_status='rejected' or n.publication_state in('claimed','sending','sent','unknown') or n.editorial_revision<>j.source_revision or n.instagram_media->j.media_index->>'file_id' is distinct from j.source_file_id then return false;end if;
 update public.video_persian_jobs set max_duration_seconds=180,state='confirm',error_code=null,updated_at=now() where id=j.id;
 return true;
end;$$;
revoke all on function public.extend_video_persian_duration(bigint,uuid,boolean) from public,anon,authenticated;
grant execute on function public.extend_video_persian_duration(bigint,uuid,boolean) to service_role;
