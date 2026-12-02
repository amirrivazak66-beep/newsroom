-- Applied production migration 20261130160350: per_operation_ai_cost_report_and_reference_rates
-- Historical schema record; do not replay automatically on production.
-- Estimates are operational reports, never an OpenAI billing/balance assertion.
create table public.ai_cost_settings(id boolean primary key default true check(id),fx_toman numeric not null check(fx_toman between 1 and 1000000000),updated_at timestamptz not null default now());
insert into public.ai_cost_settings(id,fx_toman) values(true,303000);
create table public.ai_cost_rates(task text primary key,label text not null,unit_usd numeric check(unit_usd between 0 and 100),updated_at timestamptz not null default now());
insert into public.ai_cost_rates(task,label,unit_usd) values
('poster_artwork','تولید تصویر پوستر',0.94/42),('creative_infographic','تولید اینفوگرافیک',0.94/42),
('creative_reel_cover','کاور خلاقانه ریلز',0.94/42),('poster_artwork_edit','ویرایش تصویر پوستر',0.94/42),('story_background','تصویر استوری',0.94/42),
('text_only_image','تصویر بدون قالب',0.16/11),('infographic_web_research','تحقیق و تحلیل اینفوگرافیک',0.68/8),
('poster_quality_review','بررسی کیفیت پوستر',0.18/53),('headline_fallback','تولید تیتر',0.18/53),('editorial_rewrite','بازنویسی خبر',0.18/53),
('news_translation_ar','ترجمه عربی',0.18/53),('news_translation_en','ترجمه انگلیسی',0.18/53),('web_search','ابزار جست‌وجوی وب',null);
create table public.ai_cost_topups(id uuid primary key default gen_random_uuid(),amount_usd numeric not null check(amount_usd>0 and amount_usd<=10000),recorded_at timestamptz not null default now(),actor text not null);
-- User-reported new top-up; does not include the previous -$0.02 or assert a live balance.
insert into public.ai_cost_topups(amount_usd,actor) values(6,'user_reported_initial');
alter table public.ai_cost_settings enable row level security;
revoke all on public.ai_cost_settings from public,anon,authenticated;
grant select,insert,update on public.ai_cost_settings to service_role;
create policy service_only on public.ai_cost_settings for all to service_role using(true) with check(true);
alter table public.ai_cost_rates enable row level security;
revoke all on public.ai_cost_rates from public,anon,authenticated;
grant select,insert,update on public.ai_cost_rates to service_role;
create policy service_only on public.ai_cost_rates for all to service_role using(true) with check(true);
alter table public.ai_cost_topups enable row level security;
revoke all on public.ai_cost_topups from public,anon,authenticated;
grant select,insert,update on public.ai_cost_topups to service_role;
create policy service_only on public.ai_cost_topups for all to service_role using(true) with check(true);
alter table public.ai_usage_events add column report_usd numeric,add column report_fx_toman numeric,add column report_basis text,add column report_web_calls integer,add column report_web_usd numeric;
create function public.snapshot_ai_cost() returns trigger language plpgsql security invoker set search_path='' as $$
declare fx numeric; rate numeric; web_rate numeric; tokens numeric;
begin
 select fx_toman into fx from public.ai_cost_settings where id=true;
 new.report_fx_toman:=fx;new.report_usd:=null;new.report_web_usd:=null;new.report_basis:='not_billable';new.report_web_calls:=0;
 if new.model='reserved' or new.provider<>'openai' then return new;end if;
 tokens:=case when jsonb_typeof(new.raw_usage->'total_tokens')='number' then (new.raw_usage->>'total_tokens')::numeric else 0 end+case when jsonb_typeof(new.raw_usage->'input_tokens')='number' then (new.raw_usage->>'input_tokens')::numeric else 0 end+case when jsonb_typeof(new.raw_usage->'output_tokens')='number' then (new.raw_usage->>'output_tokens')::numeric else 0 end;
 if new.status<>'succeeded' and tokens<=0 then return new;end if;
 select unit_usd into rate from public.ai_cost_rates where task=new.task;
 if new.cost_known and new.estimated_cost_usd is not null then new.report_usd:=new.estimated_cost_usd;new.report_basis:='usage_estimate';
 elsif rate is not null then new.report_usd:=rate;new.report_basis:='reference_estimate';else new.report_basis:='unpriced';end if;
 if new.task='infographic_web_research' then
  if jsonb_typeof(new.raw_usage->'web_search_calls')='number' then new.report_web_calls:=greatest(0,least(20,(new.raw_usage->>'web_search_calls')::integer));else new.report_web_calls:=null;end if;
  select unit_usd into web_rate from public.ai_cost_rates where task='web_search';
  if new.report_web_calls is not null and (new.report_web_calls=0 or web_rate is not null) then new.report_web_usd:=coalesce(web_rate,0)*new.report_web_calls;end if;
 end if;
 return new;
end;$$;
revoke all on function public.snapshot_ai_cost() from public,anon,authenticated;
grant execute on function public.snapshot_ai_cost() to service_role;
create trigger snapshot_ai_cost before insert or update of status,estimated_cost_usd,cost_known,raw_usage on public.ai_usage_events for each row execute function public.snapshot_ai_cost();
-- Existing events get explicit historical estimates; original usage/cost records remain intact.
update public.ai_usage_events set status=status;
create function public.ai_cost_report(p_from timestamptz,p_until timestamptz) returns jsonb language plpgsql security invoker set search_path='' as $$
declare result jsonb;
begin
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
 ),credit as (select min(recorded_at) since,coalesce(sum(amount_usd),0) funded from public.ai_cost_topups), spending as(
 select coalesce(sum(report_usd),0)+coalesce(sum(report_web_usd),0) spent from public.ai_usage_events,credit where created_at>=credit.since and provider='openai' and model<>'reserved'
 )
 select jsonb_build_object('settings',(select to_jsonb(s) from public.ai_cost_settings s where id=true),'rates',(select jsonb_agg(r order by task) from public.ai_cost_rates r),
 'rows',coalesce((select jsonb_agg(to_jsonb(rows)||jsonb_build_object('rial',toman*10,'unit_usd',case when priced>0 then usd/priced end,'unit_toman',case when priced>0 then toman/priced end) order by usd desc) from rows),'[]'::jsonb),
 'total_usd',(select coalesce(sum(usd),0) from rows),'total_toman',(select coalesce(sum(toman),0) from rows),'total_rial',(select coalesce(sum(toman)*10,0) from rows),
 'credit',(select jsonb_build_object('reported_topups_usd',funded,'since',since,'estimated_spend_usd',spent,'estimated_remaining_usd',funded-spent,'unpriced_events',(select count(*) from public.ai_usage_events where created_at>=credit.since and (report_basis='unpriced' or task='infographic_web_research' and report_basis<>'not_billable' and report_web_usd is null))) from credit,spending),
 'from',p_from,'until',p_until,'generated_at',now()) into result;
 return result;
end;$$;
revoke all on function public.ai_cost_report(timestamptz,timestamptz) from public,anon,authenticated;
grant execute on function public.ai_cost_report(timestamptz,timestamptz) to service_role;
create function public.update_ai_cost_settings(p_fx numeric,p_rates jsonb) returns void language plpgsql security invoker set search_path='' as $$
declare r jsonb;
begin
 if p_fx is null or p_fx<1 or p_fx>1000000000 or jsonb_typeof(p_rates) is distinct from 'array' or jsonb_array_length(p_rates)>30 then raise exception 'invalid_cost_settings';end if;
 update public.ai_cost_settings set fx_toman=p_fx,updated_at=now() where id=true;
 for r in select * from jsonb_array_elements(p_rates) loop
  if not exists(select 1 from public.ai_cost_rates where task=r->>'task') then raise exception 'unknown_task';end if;
  update public.ai_cost_rates set unit_usd=(r->>'unit_usd')::numeric,updated_at=now() where task=r->>'task';
 end loop;
end;$$;
revoke all on function public.update_ai_cost_settings(numeric,jsonb) from public,anon,authenticated;
grant execute on function public.update_ai_cost_settings(numeric,jsonb) to service_role;
;

