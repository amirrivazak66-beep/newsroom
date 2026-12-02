-- Applied production migration 20261201203329: instagram_import_scheduler_gated_by_settings
-- Historical schema record; do not replay automatically on production.
select cron.schedule('radin-instagram-import-every-minute','* * * * *',$job$
 select net.http_post(
  url:='https://gtbrkufbsllbosdyogfx.supabase.co/functions/v1/radin-instagram-import',
  headers:=jsonb_build_object('Content-Type','application/json','x-radin-cron-secret',(select decrypted_secret from vault.decrypted_secrets where name='RADIN_CRON_SECRET' order by created_at desc limit 1)),body:='{}'::jsonb
 ) where exists(select 1 from public.instagram_import_settings where id=true and enabled)
 and exists(select 1 from public.instagram_import_jobs where state in('queued','submitted','ready'));
 $job$);
;

