select cron.schedule('radin-studio-async-every-minute','* * * * *',$job$
 select net.http_post(
  url:='https://gtbrkufbsllbosdyogfx.supabase.co/functions/v1/radin-video-persian',
  headers:=jsonb_build_object('Content-Type','application/json','x-radin-cron-secret',(select decrypted_secret from vault.decrypted_secrets where name='RADIN_CRON_SECRET' order by created_at desc limit 1)),
  body:='{"studio_tick":true}'::jsonb,
  timeout_milliseconds:=15000
 ) where exists(
  select 1 from public.bot_activity
  where event_type='radin_studio_private_result' and details->>'state' in ('studio_async_queued','studio_async_waiting','studio_async_dispatching')
 );
$job$);