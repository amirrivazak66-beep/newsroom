-- Applied production migration 20261201111339: budget_controlled_preview_retry_limit
-- Historical schema record; do not replay automatically on production.
CREATE OR REPLACE FUNCTION public.claim_radin_preview()
 RETURNS SETOF radin_preview_jobs
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare attempt_cap integer;
begin
 select max_retries+1 into attempt_cap from public.ai_budget_policy where id=true;
  -- One renderer at a time across every Edge Function instance.
  perform pg_catalog.pg_advisory_xact_lock(728194206);
  update public.radin_preview_jobs set state=case when attempts>=attempt_cap then 'failed' else 'queued' end,
    available_at=now(),locked_at=null,lease_token=null,last_error='Processing lease expired',updated_at=now()
    where state='processing' and locked_at<now()-interval '5 minutes';
  update public.radin_preview_jobs set state='failed',last_error='Retry limit reached',updated_at=now() where state='queued' and attempts>=attempt_cap;
  if exists(select 1 from public.radin_preview_jobs where state='processing') then return; end if;
  -- Remove jobs for news that was rejected/deleted/published while waiting.
  update public.radin_preview_jobs j set state='complete',updated_at=now()
    where j.state='queued' and not exists(select 1 from public.news_items n where n.id=j.item_id and not n.published and n.review_status<>'rejected');
  return query update public.radin_preview_jobs set state='processing',attempts=attempts+1,
    locked_at=clock_timestamp(),lease_token=gen_random_uuid(),updated_at=now()
    where item_id=(select item_id from public.radin_preview_jobs where state='queued' and available_at<=now()
      order by requested_at desc,item_id desc limit 1 for update skip locked)
    returning *;
end;
$function$;

CREATE OR REPLACE FUNCTION public.finish_radin_preview(p_item_id uuid, p_lease uuid, p_error text DEFAULT NULL::text)
 RETURNS boolean
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare changed integer;attempt_cap integer;
begin
 select max_retries+1 into attempt_cap from public.ai_budget_policy where id=true;
  update public.radin_preview_jobs set
    state=case when requested_at>locked_at then 'queued' when p_error is null then 'complete' when p_error~'^ai_budget_' then 'failed' when attempts<attempt_cap then 'queued' else 'failed' end,
    attempts=case when requested_at>locked_at then 0 else attempts end,
    available_at=case when p_error is null or requested_at>locked_at then now() else now()+interval '1 minute' end,
    last_error=left(p_error,500),locked_at=null,lease_token=null,updated_at=now()
    where item_id=p_item_id and state='processing' and lease_token=p_lease;
  get diagnostics changed=row_count;
  return changed=1;
end;
$function$;


;

