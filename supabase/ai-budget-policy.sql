create table public.ai_budget_policy(id boolean primary key default true check(id),daily_usd numeric not null default 1 check(daily_usd>0 and daily_usd<=10000),monthly_usd numeric not null default 30 check(monthly_usd>0 and monthly_usd<=100000),assistant_daily_usd numeric not null default 1 check(assistant_daily_usd>0 and assistant_daily_usd<=10000),max_retries integer not null default 1 check(max_retries between 0 and 5),minimum_balance_usd numeric not null default 1 check(minimum_balance_usd between 0 and 10000),warning_percent integer not null default 25 check(warning_percent between 1 and 99),updated_at timestamptz not null default now());
insert into public.ai_budget_policy(id) values(true);
create table public.ai_assistant_budgets(telegram_user_id bigint primary key references public.telegram_assistants(telegram_user_id),daily_usd numeric not null check(daily_usd>0 and daily_usd<=10000),updated_at timestamptz not null default now());
create table public.ai_budget_reservations(id uuid primary key default gen_random_uuid(),item_id uuid references public.news_items(id),assistant_id bigint,kind text not null check(kind in('text','image')),provider text not null,estimate_usd numeric not null check(estimate_usd>=0),charged_usd numeric not null default 0 check(charged_usd>=0),state text not null default 'held' check(state in('held','settled','failed','unknown')),created_at timestamptz not null default now(),updated_at timestamptz not null default now());
create index ai_budget_reservation_time on public.ai_budget_reservations(created_at,assistant_id);
create table public.ai_budget_alerts(id uuid primary key default gen_random_uuid(),scope text not null,period_start timestamptz not null,assistant_id bigint not null default 0,threshold integer not null,spent_usd numeric not null,limit_usd numeric not null,state text not null default 'pending' check(state in('pending','sending','sent','failed','unknown')),created_at timestamptz not null default now(),unique(scope,period_start,assistant_id,threshold));
alter table public.ai_budget_policy enable row level security;
revoke all on public.ai_budget_policy from public,anon,authenticated;
grant select,insert,update on public.ai_budget_policy to service_role;
create policy service_only on public.ai_budget_policy for all to service_role using(true) with check(true);
alter table public.ai_assistant_budgets enable row level security;
revoke all on public.ai_assistant_budgets from public,anon,authenticated;
grant select,insert,update on public.ai_assistant_budgets to service_role;
create policy service_only on public.ai_assistant_budgets for all to service_role using(true) with check(true);
alter table public.ai_budget_reservations enable row level security;
revoke all on public.ai_budget_reservations from public,anon,authenticated;
grant select,insert,update on public.ai_budget_reservations to service_role;
create policy service_only on public.ai_budget_reservations for all to service_role using(true) with check(true);
alter table public.ai_budget_alerts enable row level security;
revoke all on public.ai_budget_alerts from public,anon,authenticated;
grant select,insert,update on public.ai_budget_alerts to service_role;
create policy service_only on public.ai_budget_alerts for all to service_role using(true) with check(true);
create function public.ai_budget_spend(p_start timestamptz,p_end timestamptz,p_assistant bigint default null) returns numeric language sql stable security invoker set search_path='' as $$
 select coalesce(sum(amount),0) from (
 select coalesce(e.report_usd,0)+coalesce(e.report_web_usd,0) amount from public.ai_usage_events e left join public.news_items n on n.id=e.item_id
 where e.provider='openai' and e.model<>'reserved' and e.created_at>=p_start and e.created_at<p_end and not(coalesce(e.raw_usage,'{}'::jsonb) ? '_radin_budget_id') and (p_assistant is null or n.telegram_chat_id=p_assistant)
 union all
 select case when r.state in('held','unknown') then r.estimate_usd else r.charged_usd end from public.ai_budget_reservations r where r.created_at>=p_start and r.created_at<p_end and (p_assistant is null or r.assistant_id=p_assistant)
 ) amounts;
$$;
create function public.ai_budget_status() returns jsonb language sql stable security invoker set search_path='' as $$
 select jsonb_build_object('policy',to_jsonb(p),'day_start',d.day_start,'month_start',d.month_start,
 'daily_spent',public.ai_budget_spend(d.day_start,now()+interval '1 second'),'monthly_spent',public.ai_budget_spend(d.month_start,now()+interval '1 second'),
 'remaining_usd',(select coalesce(sum(amount_usd),0) from public.ai_cost_topups)-public.ai_budget_spend((select min(recorded_at) from public.ai_cost_topups),now()+interval '1 second'),
 'assistants',coalesce((select jsonb_agg(jsonb_build_object('id',a.telegram_user_id,'daily_usd',coalesce(b.daily_usd,p.assistant_daily_usd),'spent',public.ai_budget_spend(d.day_start,now()+interval '1 second',a.telegram_user_id))) from public.telegram_assistants a left join public.ai_assistant_budgets b using(telegram_user_id) where a.active),'[]'::jsonb))
 from public.ai_budget_policy p cross join lateral(select date_trunc('day',now() at time zone 'Asia/Tehran') at time zone 'Asia/Tehran' day_start,date_trunc('month',now() at time zone 'Asia/Tehran') at time zone 'Asia/Tehran' month_start)d where p.id;
$$;
create function public.reserve_ai_budget(p_item uuid,p_kind text,p_provider text) returns jsonb language plpgsql security invoker set search_path='' as $$
declare policy public.ai_budget_policy%rowtype;metrics jsonb;actor bigint;assistant_limit numeric;estimate numeric;reservation uuid;legacy jsonb;failures integer;last_success timestamptz;
begin
 select * into policy from public.ai_budget_policy where id=true for update;
 if p_kind not in('text','image') or p_provider not in('openai','gemini','research') then return jsonb_build_object('allowed',false,'reason','ai_budget_invalid_request');end if;
 select a.telegram_user_id into actor from public.news_items n join public.telegram_assistants a on a.telegram_user_id=n.telegram_chat_id and a.active where n.id=p_item;
 estimate:=case when p_provider='gemini' then 0 when p_provider='research' then 0.30 when p_kind='image' then 0.10 else 0.02 end;
 select max(created_at) into last_success from public.ai_budget_reservations where item_id=p_item and kind=p_kind and state='settled';
 select count(*) into failures from public.ai_budget_reservations where item_id=p_item and kind=p_kind and state in('failed','unknown') and created_at>coalesce(last_success,'epoch');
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
end;$$;
create function public.finish_ai_budget(p_id uuid,p_state text) returns void language plpgsql security invoker set search_path='' as $$
begin
 if p_state not in('failed','unknown') then raise exception 'invalid_budget_state';end if;
 update public.ai_budget_reservations set state=p_state,updated_at=now() where id=p_id and state='held';
end;$$;
create function public.queue_ai_budget_alerts() returns void language plpgsql security invoker set search_path='' as $$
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
create function public.settle_ai_budget_usage() returns trigger language plpgsql security invoker set search_path='' as $$
declare operation uuid;
begin
 if coalesce(new.raw_usage->>'_radin_budget_id','')!~'^[a-f0-9-]{36}$' then return new;end if;
 operation:=(new.raw_usage->>'_radin_budget_id')::uuid;
 update public.ai_budget_reservations set state=case when new.status='succeeded' then 'settled' else 'failed' end,
 charged_usd=coalesce(new.report_usd,0)+coalesce(new.report_web_usd,case when new.task='infographic_web_research' and new.report_basis<>'not_billable' then 0.02 else 0 end),updated_at=now()
 where id=operation and item_id=new.item_id and state='held';
 perform public.queue_ai_budget_alerts();
 return new;
end;$$;
create trigger settle_ai_budget_usage after insert on public.ai_usage_events for each row execute function public.settle_ai_budget_usage();
create function public.update_ai_budget_policy(p_key text,p_value numeric,p_actor text,p_assistant bigint default null) returns jsonb language plpgsql security invoker set search_path='' as $$
begin
 perform 1 from public.ai_budget_policy where id=true for update;
 if p_assistant is not null then
  if not exists(select 1 from public.telegram_assistants where telegram_user_id=p_assistant and active) then raise exception 'assistant_not_active';end if;
  insert into public.ai_assistant_budgets(telegram_user_id,daily_usd) values(p_assistant,p_value) on conflict(telegram_user_id) do update set daily_usd=excluded.daily_usd,updated_at=now();
 elsif p_key='daily' then update public.ai_budget_policy set daily_usd=p_value where id;
 elsif p_key='monthly' then update public.ai_budget_policy set monthly_usd=p_value where id;
 elsif p_key='assistant' then update public.ai_budget_policy set assistant_daily_usd=p_value where id;
 elsif p_key='retries' and p_value=trunc(p_value) then update public.ai_budget_policy set max_retries=p_value::integer where id;
 elsif p_key='minimum' then update public.ai_budget_policy set minimum_balance_usd=p_value where id;
 elsif p_key='warning' and p_value=trunc(p_value) then update public.ai_budget_policy set warning_percent=p_value::integer where id;
 else raise exception 'invalid_budget_setting';end if;
 update public.ai_budget_policy set updated_at=now() where id;
 insert into public.bot_activity(event_type,actor,details) values('budget_policy_updated',p_actor,jsonb_build_object('key',p_key,'value',p_value,'assistant',p_assistant));
 return public.ai_budget_status();
end;$$;
revoke all on function public.ai_budget_spend(timestamptz,timestamptz,bigint) from public,anon,authenticated;
grant execute on function public.ai_budget_spend(timestamptz,timestamptz,bigint) to service_role;
revoke all on function public.ai_budget_status() from public,anon,authenticated;
grant execute on function public.ai_budget_status() to service_role;
revoke all on function public.reserve_ai_budget(uuid,text,text) from public,anon,authenticated;
grant execute on function public.reserve_ai_budget(uuid,text,text) to service_role;
revoke all on function public.finish_ai_budget(uuid,text) from public,anon,authenticated;
grant execute on function public.finish_ai_budget(uuid,text) to service_role;
revoke all on function public.queue_ai_budget_alerts() from public,anon,authenticated;
grant execute on function public.queue_ai_budget_alerts() to service_role;
revoke all on function public.settle_ai_budget_usage() from public,anon,authenticated;
grant execute on function public.settle_ai_budget_usage() to service_role;
revoke all on function public.update_ai_budget_policy(text,numeric,text,bigint) from public,anon,authenticated;
grant execute on function public.update_ai_budget_policy(text,numeric,text,bigint) to service_role;
