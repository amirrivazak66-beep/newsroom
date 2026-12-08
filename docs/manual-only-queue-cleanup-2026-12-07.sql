-- Historical runbook, not an automatic migration. Set radin.cleanup.manager_ids to the verified comma-separated manager list.
select pg_catalog.pg_advisory_xact_lock(728194207);
select pg_catalog.pg_advisory_xact_lock(728194206);
update public.bot_settings set manual_queue_only=true,updated_at=now() where id='main' and manual_queue_only=false;
with candidates as materialized (
  select n.id,n.review_status,n.scheduled_at,n.manual_schedule,
         n.telegram_chat_id = any(coalesce(string_to_array(nullif(current_setting('radin.cleanup.manager_ids',true),''),',')::bigint[],array[]::bigint[])) as manager
  from public.news_items n
  where n.telegram_chat_id is not null and (n.telegram_chat_id = any(coalesce(string_to_array(nullif(current_setting('radin.cleanup.manager_ids',true),''),',')::bigint[],array[]::bigint[])) or exists(select 1 from public.telegram_assistants a where a.telegram_user_id=n.telegram_chat_id and a.active))
    and n.published=false and n.telegram_message_id is null and n.publication_state='idle'
    and n.review_status in ('pending','approved') and not (n.manual_schedule is true and n.scheduled_at is not null)
    and not exists(select 1 from public.radin_preview_jobs p where p.item_id=n.id and p.state='processing')
  for update of n
), cleared as (
  update public.news_items n set scheduled_at=null, publication_state='blocked', updated_at=now()
  from candidates c where n.id=c.id
   and n.published=false and n.telegram_message_id is null and n.publication_state='idle'
   and not (n.manual_schedule is true and n.scheduled_at is not null)
  returning n.id,c.manager,c.review_status,c.scheduled_at,c.manual_schedule
), jobs as (
  update public.radin_preview_jobs p set state='complete',last_error='manual_queue_cleanup',locked_at=null,lease_token=null,updated_at=now()
  from cleared c where p.item_id=c.id and p.state in ('queued','failed') returning p.item_id
), activity as (
  insert into public.bot_activity(event_type,item_id,actor,details)
  select 'queue_removed',id,'manager_requested_cleanup',
    jsonb_build_object('previous_state','idle','previous_review_status',review_status,'previous_scheduled_at',scheduled_at,'previous_manual_schedule',manual_schedule)
  from cleared returning item_id
)
select count(*) filter(where manager) removed_manager,count(*) filter(where not manager) removed_assistant,
 (select count(*) from jobs) cancelled_preview_jobs,(select count(*) from activity) audit_rows from cleared;
