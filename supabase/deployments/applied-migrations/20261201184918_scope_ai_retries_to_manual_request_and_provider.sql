-- Applied production migration 20261201184918: scope_ai_retries_to_manual_request_and_provider
-- Historical schema record; do not replay automatically on production.
CREATE OR REPLACE FUNCTION public.reserve_ai_budget(p_item uuid, p_kind text, p_provider text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare policy public.ai_budget_policy%rowtype;metrics jsonb;actor bigint;assistant_limit numeric;estimate numeric;reservation uuid;legacy jsonb;failures integer;last_success timestamptz;manual_request timestamptz;
begin
 select * into policy from public.ai_budget_policy where id=true for update;
 if p_kind not in('text','image') or p_provider not in('openai','gemini','research') then return jsonb_build_object('allowed',false,'reason','ai_budget_invalid_request');end if;
 select a.telegram_user_id into actor from public.news_items n join public.telegram_assistants a on a.telegram_user_id=n.telegram_chat_id and a.active where n.id=p_item;
 estimate:=case when p_provider='gemini' then 0 when p_provider='research' then 0.30 when p_kind='image' then 0.10 else 0.02 end;
 select max(created_at) into last_success from public.ai_budget_reservations where item_id=p_item and kind=p_kind and provider=p_provider and state='settled';
 select requested_at into manual_request from public.radin_preview_jobs where item_id=p_item;
 select count(*) into failures from public.ai_budget_reservations where item_id=p_item and kind=p_kind and provider=p_provider and state in('failed','unknown') and created_at>greatest(coalesce(last_success,'epoch'),coalesce(manual_request,'epoch'));
 if failures>=policy.max_retries+1 then return jsonb_build_object('allowed',false,'reason','ai_budget_retry_limit');end if;
 metrics:=public.ai_budget_status();
 if (metrics->>'remaining_usd')::numeric-estimate<policy.minimum_balance_usd then return jsonb_build_object('allowed',false,'reason','ai_budget_minimum_balance');end if;
 if (metrics->>'daily_spent')::numeric+estimate>policy.daily_usd then return jsonb_build_object('allowed',false,'reason','ai_budget_daily_limit');end if;
 if (metrics->>'monthly_spent')::numeric+estimate>policy.monthly_usd then return jsonb_build_object('allowed',false,'reason','ai_budget_monthly_limit');end if;
 if actor is not null then
  select coalesce((select daily_usd from public.ai_assistant_budgets where telegram_user_id=actor),policy.assistant_daily_usd) into assistant_limit;
  if public.ai_budget_spend((metrics->>'day_start')::timestamptz,now()+interval '1 second',actor)+estimate>assistant_limit then return jsonb_build_object('allowed',false,'reason','ai_budget_assistant_limit');end if;
 end if;
 legacy:=public.reserve_ai_operation(p_item,p_kind);
 if coalesce((legacy->>'allowed')::boolean,false) is not true then return jsonb_build_object('allowed',false,'reason','ai_budget_request_limit');end if;
 insert into public.ai_budget_reservations(item_id,assistant_id,kind,provider,estimate_usd) values(p_item,actor,p_kind,p_provider,estimate) returning id into reservation;
 return jsonb_build_object('allowed',true,'id',reservation,'estimate_usd',estimate);
end;$function$
;
;

