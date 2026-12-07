CREATE OR REPLACE FUNCTION public.finish_radin_preview_v2(p_item_id uuid, p_lease uuid, p_error text DEFAULT NULL::text)
 RETURNS text
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare final_state text; attempt_cap integer;
begin
 select max_retries+1 into attempt_cap from public.ai_budget_policy where id=true;
  update public.radin_preview_jobs set
    state=case when requested_at>locked_at then 'queued' when p_error is null then 'complete' when p_error~'^ai_budget_' or p_error in ('economic_source_image_required','poster_choice_required') then 'failed' when attempts<attempt_cap then 'queued' else 'failed' end,
    attempts=case when requested_at>locked_at then 0 else attempts end,
    available_at=case when p_error is null or requested_at>locked_at then now() else now()+interval '1 minute' end,
    last_error=left(p_error,500),locked_at=null,lease_token=null,updated_at=now()
    where item_id=p_item_id and state='processing' and lease_token=p_lease
    returning state into final_state;
  return final_state;
end;
$function$;

REVOKE ALL ON FUNCTION public.finish_radin_preview_v2(uuid,uuid,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.finish_radin_preview_v2(uuid,uuid,text) TO service_role;
