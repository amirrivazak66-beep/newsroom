create or replace function public.infographic_confirmed_retry(p_item uuid,p_kind text,p_provider text) returns jsonb language plpgsql security invoker set search_path='' as $$
declare consent timestamptz;
begin
 select max(t.expires_at-interval '15 minutes') into consent from public.infographic_studio_tickets t join public.infographic_studio_jobs j on j.id=t.job_id and j.actor_id=t.actor_id
 where j.item_id=p_item and t.consumed and t.expires_at>=j.updated_at and t.stamp<j.updated_at
 and ((t.operation='read' and j.state='reading' and p_kind='text' and p_provider='research') or (t.operation='web' and j.state='researching' and p_kind='text' and p_provider='research') or (t.operation='design' and j.state='designing' and p_kind='image' and p_provider='openai'));
 if consent is null then return null;end if;
 -- A fresh explicit confirmation never releases money or bypasses uncertain/active work.
 if exists(select 1 from public.ai_budget_reservations where item_id=p_item and state in('held','unknown')) then return jsonb_build_object('allowed',false,'reason','studio_previous_receipt_unresolved');end if;
 if exists(select 1 from public.ai_budget_reservations where item_id=p_item and kind=p_kind and provider=p_provider and created_at>=consent) then return jsonb_build_object('allowed',false,'reason','studio_confirmation_already_attempted');end if;
 return jsonb_build_object('allowed',true,'requested_at',consent);
end;$$;
revoke all on function public.infographic_confirmed_retry(uuid,text,text) from public,anon,authenticated;
grant execute on function public.infographic_confirmed_retry(uuid,text,text) to service_role;

CREATE OR REPLACE FUNCTION public.reserve_ai_budget(p_item uuid, p_kind text, p_provider text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare policy public.ai_budget_policy%rowtype;metrics jsonb;actor bigint;assistant_limit numeric;estimate numeric;reservation uuid;legacy jsonb;failures integer;last_success timestamptz;manual_request timestamptz;studio_retry jsonb;
begin
 select * into policy from public.ai_budget_policy where id=true for update;
 if p_kind not in('text','image') or p_provider not in('openai','gemini','research') then return jsonb_build_object('allowed',false,'reason','ai_budget_invalid_request');end if;
 select a.telegram_user_id into actor from public.news_items n join public.telegram_assistants a on a.telegram_user_id=n.telegram_chat_id and a.active where n.id=p_item;
 estimate:=case when p_provider='gemini' then 0 when p_provider='research' then 0.30 when p_kind='image' then 0.10 else 0.02 end;
 select max(created_at) into last_success from public.ai_budget_reservations where item_id=p_item and kind=p_kind and provider=p_provider and state='settled';
 select requested_at into manual_request from public.radin_preview_jobs where item_id=p_item;
 studio_retry:=public.infographic_confirmed_retry(p_item,p_kind,p_provider);
 if studio_retry is not null then
  if not (studio_retry->>'allowed')::boolean then return studio_retry;end if;
  manual_request:=greatest(manual_request,(studio_retry->>'requested_at')::timestamptz);
 end if;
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

