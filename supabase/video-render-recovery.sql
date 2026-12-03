-- Only deterministic media rendering can resume; AI and Telegram delivery remain manual on uncertainty.
create or replace function public.recover_stale_video_renders() returns integer
language plpgsql security invoker set search_path='' as $$
declare affected integer;
begin
 update public.video_persian_jobs j set state='translated',error_code=null,
 render_progress=jsonb_set(coalesce(j.render_progress,'{}'::jsonb),'{recoveries}',to_jsonb(coalesce((j.render_progress->>'recoveries')::integer,0)+1)),updated_at=now()
 from public.news_items n
 where j.item_id=n.id and j.state='rendering' and j.updated_at<now()-interval '5 minutes'
 and coalesce((j.render_progress->>'recoveries')::integer,0)<2
 and j.transcript is not null and j.translation is not null and j.output_file_id is null
 and n.published=false and n.review_status<>'rejected'
 and coalesce(n.publication_state,'idle') not in('claimed','sending','unknown','sent')
 and n.editorial_revision=j.source_revision and public.video_persian_source_matches(j,n);
 get diagnostics affected=row_count;return affected;
end;$$;
revoke all on function public.recover_stale_video_renders() from public,anon,authenticated;
grant execute on function public.recover_stale_video_renders() to service_role;
select cron.schedule('radin-video-persian-every-minute','* * * * *',$job$
 select public.recover_stale_video_renders();
 update public.video_persian_jobs set state='unknown',error_code='worker_interrupted_no_automatic_retry',updated_at=now() where state in('transcribing','translating','rendering','delivering') and updated_at<now()-interval '5 minutes';
 select net.http_post(url:='https://gtbrkufbsllbosdyogfx.supabase.co/functions/v1/radin-video-persian',headers:=jsonb_build_object('Content-Type','application/json','x-radin-cron-secret',(select decrypted_secret from vault.decrypted_secrets where name='RADIN_CRON_SECRET' order by created_at desc limit 1)),body:='{}'::jsonb) where exists(select 1 from public.video_persian_jobs where state in('queued','transcribed','translated','rendered'));
$job$);
