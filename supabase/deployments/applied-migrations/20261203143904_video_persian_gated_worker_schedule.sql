-- Applied migration; historical record, not an instruction to replay on production.
create index if not exists video_persian_queue_idx on public.video_persian_jobs(created_at) where state in('queued','transcribed','translated','rendered');
select cron.schedule('radin-video-persian-every-minute','* * * * *',$job$
 update public.video_persian_jobs set state='unknown',error_code='worker_interrupted_no_automatic_retry',updated_at=now() where state in('transcribing','translating','rendering','delivering') and updated_at<now()-interval '5 minutes';
 select net.http_post(url:='https://gtbrkufbsllbosdyogfx.supabase.co/functions/v1/radin-video-persian',headers:=jsonb_build_object('Content-Type','application/json','x-radin-cron-secret',(select decrypted_secret from vault.decrypted_secrets where name='RADIN_CRON_SECRET' order by created_at desc limit 1)),body:='{}'::jsonb) where exists(select 1 from public.video_persian_jobs where state in('queued','transcribed','translated','rendered'));
$job$);
;

