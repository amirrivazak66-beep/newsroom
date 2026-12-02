-- Applied production migration 20261202130013: assistant_private_ai_costs_and_alerts
-- Historical schema record; do not replay automatically on production.
create function public.assistant_ai_cost_status(p_actor bigint) returns jsonb language plpgsql stable security invoker set search_path='' as $$
declare d timestamptz; e timestamptz; cap numeric; spent numeric; poster_cap integer; poster_used integer;
begin
 if p_actor is null or p_actor<=0 or not exists(select 1 from public.telegram_assistants where telegram_user_id=p_actor and active) then return jsonb_build_object('error','assistant_access_denied');end if;
 d:=date_trunc('day',now() at time zone 'Asia/Tehran') at time zone 'Asia/Tehran';
 e:=(date_trunc('day',now() at time zone 'Asia/Tehran')+interval '1 day') at time zone 'Asia/Tehran';
 select coalesce(b.daily_usd,p.assistant_daily_usd) into cap from public.ai_budget_policy p left join public.ai_assistant_budgets b on b.telegram_user_id=p_actor where p.id;
 select daily_limit into poster_cap from public.assistant_poster_quota_policy where id=true;
 if cap is null or poster_cap is null then return jsonb_build_object('error','assistant_budget_unavailable');end if;
 spent:=public.ai_budget_spend(d,now()+interval '1 second',p_actor);
 poster_used:=public.assistant_poster_used(p_actor,d);
 return jsonb_build_object('actor_id',p_actor,'day_start',d,'day_end',e,'as_of',now(),'budget',jsonb_build_object('used_usd',spent,'daily_usd',cap,'remaining_usd',greatest(0,cap-spent)),'posters',jsonb_build_object('used',poster_used,'daily_limit',poster_cap,'remaining',greatest(0,poster_cap-poster_used)));
end;$$;
revoke all on function public.assistant_ai_cost_status(bigint) from public,anon,authenticated;
grant execute on function public.assistant_ai_cost_status(bigint) to service_role;

create table public.assistant_ai_budget_alerts(
 id uuid primary key default gen_random_uuid(),
 assistant_id bigint not null references public.telegram_assistants(telegram_user_id) on delete cascade,
 period_start timestamptz not null,
 metric text not null check(metric in('budget','posters')),
 threshold integer not null check(threshold in(25,50,75,95)),
 used numeric not null check(used>=0),limit_value numeric not null check(limit_value>0),
 state text not null default 'pending' check(state in('pending','sending','sent','failed','unknown','superseded')),
 created_at timestamptz not null default now(),updated_at timestamptz not null default now(),
 unique(assistant_id,period_start,metric,threshold)
);
alter table public.assistant_ai_budget_alerts enable row level security;
revoke all on public.assistant_ai_budget_alerts from public,anon,authenticated;
grant select,insert,update on public.assistant_ai_budget_alerts to service_role;
create policy assistant_ai_alerts_service_only on public.assistant_ai_budget_alerts for all to service_role using(true) with check(true);
create index assistant_ai_alerts_pending_idx on public.assistant_ai_budget_alerts(created_at) where state='pending';

create function public.queue_assistant_ai_alerts() returns void language plpgsql security invoker set search_path='' as $$
declare a record; snapshot jsonb; metric_name text; used_value numeric; cap_value numeric; highest integer; threshold_value integer;
begin
 update public.assistant_ai_budget_alerts set state='unknown',updated_at=now() where state='sending' and updated_at<now()-interval '5 minutes';
 for a in select telegram_user_id from public.telegram_assistants where active loop
  snapshot:=public.assistant_ai_cost_status(a.telegram_user_id);
  if snapshot ? 'error' then continue;end if;
  foreach metric_name in array array['budget','posters'] loop
   if metric_name='budget' then used_value:=(snapshot->'budget'->>'used_usd')::numeric;cap_value:=(snapshot->'budget'->>'daily_usd')::numeric;
   else used_value:=(snapshot->'posters'->>'used')::numeric;cap_value:=(snapshot->'posters'->>'daily_limit')::numeric;end if;
   if cap_value<=0 then continue;end if;
   select max(v) into highest from unnest(array[25,50,75,95]) as t(v) where used_value*100>=cap_value*v;
   if highest is null then continue;end if;
   foreach threshold_value in array array[25,50,75,95] loop
    if threshold_value>highest then continue;end if;
    insert into public.assistant_ai_budget_alerts(assistant_id,period_start,metric,threshold,used,limit_value,state)
    values(a.telegram_user_id,(snapshot->>'day_start')::timestamptz,metric_name,threshold_value,used_value,cap_value,case when threshold_value<highest then 'superseded' else 'pending' end) on conflict do nothing;
    if threshold_value<highest then update public.assistant_ai_budget_alerts set state='superseded',updated_at=now() where assistant_id=a.telegram_user_id and period_start=(snapshot->>'day_start')::timestamptz and metric=metric_name and threshold=threshold_value and state='pending';end if;
   end loop;
  end loop;
 end loop;
end;$$;
revoke all on function public.queue_assistant_ai_alerts() from public,anon,authenticated;
grant execute on function public.queue_assistant_ai_alerts() to service_role;
;

