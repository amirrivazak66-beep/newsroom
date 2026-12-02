-- Applied production migration 20261202130147: assistant_ai_budget_alert_schedule
-- Historical schema record; do not replay automatically on production.
select cron.schedule('radin-assistant-ai-alerts-every-minute','* * * * *',$job$
 select public.queue_assistant_ai_alerts();
 select net.http_post(
  url:='https://gtbrkufbsllbosdyogfx.supabase.co/functions/v1/radin-assistant-budget-alerts',
  headers:=jsonb_build_object('Content-Type','application/json','x-radin-cron-secret',(select decrypted_secret from vault.decrypted_secrets where name='RADIN_CRON_SECRET' order by created_at desc limit 1)),body:='{}'::jsonb
 ) where exists(select 1 from public.assistant_ai_budget_alerts where state='pending');
$job$);
;

