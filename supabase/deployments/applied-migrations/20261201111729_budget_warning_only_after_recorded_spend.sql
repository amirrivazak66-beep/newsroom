-- Applied production migration 20261201111729: budget_warning_only_after_recorded_spend
-- Historical schema record; do not replay automatically on production.
create or replace function public.queue_ai_budget_alerts() returns void language plpgsql security invoker set search_path='' as $$
declare metrics jsonb;policy jsonb;assistant jsonb;
begin
 metrics:=public.ai_budget_status();policy:=metrics->'policy';
 -- Warnings are based on recorded expenditure; pending/uncertain holds only block overspending.
 metrics:=jsonb_set(metrics,'{daily_spent}',to_jsonb((metrics->>'daily_spent')::numeric-(select coalesce(sum(estimate_usd),0) from public.ai_budget_reservations where state in('held','unknown') and created_at>=(metrics->>'day_start')::timestamptz)));
 metrics:=jsonb_set(metrics,'{monthly_spent}',to_jsonb((metrics->>'monthly_spent')::numeric-(select coalesce(sum(estimate_usd),0) from public.ai_budget_reservations where state in('held','unknown') and created_at>=(metrics->>'month_start')::timestamptz)));
 if (metrics->>'daily_spent')::numeric>=(policy->>'daily_usd')::numeric*(policy->>'warning_percent')::numeric/100 then
 insert into public.ai_budget_alerts(scope,period_start,threshold,spent_usd,limit_usd) values('daily',(metrics->>'day_start')::timestamptz,(policy->>'warning_percent')::integer,(metrics->>'daily_spent')::numeric,(policy->>'daily_usd')::numeric) on conflict do nothing;end if;
 if (metrics->>'monthly_spent')::numeric>=(policy->>'monthly_usd')::numeric*(policy->>'warning_percent')::numeric/100 then
 insert into public.ai_budget_alerts(scope,period_start,threshold,spent_usd,limit_usd) values('monthly',(metrics->>'month_start')::timestamptz,(policy->>'warning_percent')::integer,(metrics->>'monthly_spent')::numeric,(policy->>'monthly_usd')::numeric) on conflict do nothing;end if;
 for assistant in select * from jsonb_array_elements(metrics->'assistants') loop
 assistant:=jsonb_set(assistant,'{spent}',to_jsonb((assistant->>'spent')::numeric-(select coalesce(sum(estimate_usd),0) from public.ai_budget_reservations where state in('held','unknown') and assistant_id=(assistant->>'id')::bigint and created_at>=(metrics->>'day_start')::timestamptz)));
 if (assistant->>'spent')::numeric>=(assistant->>'daily_usd')::numeric*(policy->>'warning_percent')::numeric/100 then
 insert into public.ai_budget_alerts(scope,period_start,assistant_id,threshold,spent_usd,limit_usd) values('assistant',(metrics->>'day_start')::timestamptz,(assistant->>'id')::bigint,(policy->>'warning_percent')::integer,(assistant->>'spent')::numeric,(assistant->>'daily_usd')::numeric) on conflict do nothing;end if;
 end loop;
end;$$;
;

