-- Applied production migration 20261130162808: retain_ai_cost_credit_history_and_charge_start
-- Historical schema record; do not replay automatically on production.
alter table public.ai_cost_topups add column fx_toman numeric not null default 303000 check(fx_toman between 1 and 1000000000);
create function public.snapshot_ai_topup_fx() returns trigger language plpgsql security invoker set search_path='' as $$
begin select fx_toman into new.fx_toman from public.ai_cost_settings where id=true;return new;end;$$;
revoke all on function public.snapshot_ai_topup_fx() from public,anon,authenticated;
grant execute on function public.snapshot_ai_topup_fx() to service_role;
create trigger snapshot_ai_topup_fx before insert on public.ai_cost_topups for each row execute function public.snapshot_ai_topup_fx();
create or replace function public.ai_cost_report(p_from timestamptz,p_until timestamptz) returns jsonb language plpgsql security invoker set search_path='' as $$
declare result jsonb;
begin
 if p_from is null then select min(recorded_at) into p_from from public.ai_cost_topups;end if;
 if p_from is null or p_until is null or p_until<=p_from or p_until-p_from>interval '367 days' then raise exception 'invalid_report_range';end if;
 with rows as (
 select e.task,coalesce(r.label,e.task) label,count(*) requests,
 count(*) filter(where e.status='succeeded') completed,count(*) filter(where e.status<>'succeeded') failed,
 count(*) filter(where e.report_basis='unpriced') unpriced,
 count(*) filter(where e.report_basis='reference_estimate') reference_count,
 coalesce(sum(e.report_usd),0) usd,coalesce(sum(e.report_usd*e.report_fx_toman),0) toman,
 count(e.report_usd) priced
 from public.ai_usage_events e left join public.ai_cost_rates r on r.task=e.task
 where e.created_at>=p_from and e.created_at<p_until and e.provider='openai' and e.model<>'reserved'
 group by e.task,r.label
 union all
 select 'web_search','ابزار جست‌وجوی وب',coalesce(sum(report_web_calls),0),coalesce(sum(report_web_calls),0),0,
 count(*) filter(where report_web_usd is null),count(*) filter(where report_web_usd>0),coalesce(sum(report_web_usd),0),coalesce(sum(report_web_usd*report_fx_toman),0),coalesce(sum(report_web_calls) filter(where report_web_usd is not null),0)
 from public.ai_usage_events where created_at>=p_from and created_at<p_until and provider='openai' and task='infographic_web_research' and report_basis<>'not_billable'
 having count(*)>0
 ),credit as (select min(recorded_at) since,coalesce(sum(amount_usd),0) funded,coalesce(sum(amount_usd*fx_toman),0) funded_toman from public.ai_cost_topups), spending as(
 select coalesce(sum(report_usd),0)+coalesce(sum(report_web_usd),0) spent,coalesce(sum((coalesce(report_usd,0)+coalesce(report_web_usd,0))*report_fx_toman),0) spent_toman from public.ai_usage_events,credit where created_at>=credit.since and provider='openai' and model<>'reserved'
 )
 select jsonb_build_object('settings',(select to_jsonb(s) from public.ai_cost_settings s where id=true),'rates',(select jsonb_agg(r order by task) from public.ai_cost_rates r),
 'rows',coalesce((select jsonb_agg(to_jsonb(rows)||jsonb_build_object('rial',toman*10,'unit_usd',case when priced>0 then usd/priced end,'unit_toman',case when priced>0 then toman/priced end) order by usd desc) from rows),'[]'::jsonb),
 'total_usd',(select coalesce(sum(usd),0) from rows),'total_toman',(select coalesce(sum(toman),0) from rows),'total_rial',(select coalesce(sum(toman)*10,0) from rows),
 'credit',(select jsonb_build_object('reported_topups_usd',funded,'since',since,'estimated_spend_usd',spent,'estimated_remaining_usd',funded-spent,'reported_topups_toman',funded_toman,'estimated_spend_toman',spent_toman,'estimated_remaining_toman',funded_toman-spent_toman,'estimated_remaining_rial',(funded_toman-spent_toman)*10,'unpriced_events',(select count(*) from public.ai_usage_events where created_at>=credit.since and (report_basis='unpriced' or task='infographic_web_research' and report_basis<>'not_billable' and report_web_usd is null))) from credit,spending),
 'topups',(select coalesce(jsonb_agg(jsonb_build_object('id',t.id,'amount_usd',t.amount_usd,'fx_toman',t.fx_toman,'toman',t.amount_usd*t.fx_toman,'rial',t.amount_usd*t.fx_toman*10,'recorded_at',t.recorded_at) order by recorded_at desc),'[]'::jsonb) from public.ai_cost_topups t),
 'history',(select coalesce(jsonb_agg(to_jsonb(h) order by h.created_at desc,h.id desc),'[]'::jsonb) from (
  select e.id,e.created_at,e.task,coalesce(r.label,e.task) label,e.status,e.report_basis,e.report_fx_toman fx_toman,
  e.report_usd unit_usd,e.report_web_usd web_usd,
  case when e.report_usd is null and e.report_web_usd is null then null else coalesce(e.report_usd,0)+coalesce(e.report_web_usd,0) end usd,
  (coalesce(e.report_usd,0)+coalesce(e.report_web_usd,0))*e.report_fx_toman toman,
  (coalesce(e.report_usd,0)+coalesce(e.report_web_usd,0))*e.report_fx_toman*10 rial,
  case when e.task='infographic_web_research' and e.report_web_usd is null then true else false end web_unpriced
  from public.ai_usage_events e left join public.ai_cost_rates r on r.task=e.task
  where e.created_at>=p_from and e.created_at<p_until and e.provider='openai' and e.model<>'reserved' and e.report_basis<>'not_billable'
  order by e.created_at desc,e.id desc limit 100
 )h),
 'history_count',(select count(*) from public.ai_usage_events where created_at>=p_from and created_at<p_until and provider='openai' and model<>'reserved' and report_basis<>'not_billable'),
 'from',p_from,'until',p_until,'generated_at',now()) into result;
 return result;
end;$$;
revoke all on function public.ai_cost_report(timestamptz,timestamptz) from public,anon,authenticated;
grant execute on function public.ai_cost_report(timestamptz,timestamptz) to service_role;
;

