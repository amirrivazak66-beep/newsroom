-- Applied production migration 20261201190713: assistant_daily_30_creative_poster_quota
-- Historical schema record; do not replay automatically on production.
create table public.assistant_poster_quota_policy(id boolean primary key default true check(id),daily_limit integer not null check(daily_limit between 0 and 500));
insert into public.assistant_poster_quota_policy values(true,30);
create table public.assistant_poster_slots(id uuid primary key default gen_random_uuid(),item_id uuid not null references public.news_items(id),assistant_id bigint not null,created_at timestamptz not null default clock_timestamp(),state text not null default 'reserved' check(state in('reserved','succeeded','failed','unknown')));
create index assistant_poster_slots_daily on public.assistant_poster_slots(assistant_id,created_at);
alter table public.assistant_poster_quota_policy enable row level security;
alter table public.assistant_poster_slots enable row level security;
revoke all on public.assistant_poster_quota_policy,public.assistant_poster_slots from public,anon,authenticated;
grant all on public.assistant_poster_quota_policy,public.assistant_poster_slots to service_role;
create policy poster_quota_service_only on public.assistant_poster_quota_policy for all to service_role using(true) with check(true);
create policy poster_slots_service_only on public.assistant_poster_slots for all to service_role using(true) with check(true);
create function public.assistant_poster_used(p_actor bigint,p_start timestamptz) returns integer language sql stable security invoker set search_path='' as $$
 select ((select count(*) from public.assistant_poster_slots where assistant_id=p_actor and created_at>=p_start and created_at<p_start+interval '1 day' and state in('reserved','succeeded','unknown'))+
 (select count(*) from public.ai_usage_events e join public.news_items n on n.id=e.item_id where n.telegram_chat_id=p_actor and e.provider='openai' and e.task in('poster_artwork','poster_artwork_edit','text_only_image') and e.status='succeeded' and coalesce(e.raw_usage->>'_radin_poster_slot','')='' and e.created_at>=p_start and e.created_at<p_start+interval '1 day'))::integer;
$$;
create function public.reserve_assistant_poster(p_item uuid) returns jsonb language plpgsql security invoker set search_path='' as $$
declare actor bigint; cap integer; used integer; slot uuid; day_start timestamptz;
begin
 select a.telegram_user_id into actor from public.news_items n join public.telegram_assistants a on a.telegram_user_id=n.telegram_chat_id and a.active where n.id=p_item;
 if actor is null then return jsonb_build_object('allowed',true,'id',null);end if;
 select daily_limit into cap from public.assistant_poster_quota_policy where id=true for update;
 if cap is null then raise exception 'poster_quota_unavailable';end if;
 day_start:=date_trunc('day',now() at time zone 'Asia/Tehran') at time zone 'Asia/Tehran';
 used:=public.assistant_poster_used(actor,day_start);
 if used>=cap then return jsonb_build_object('allowed',false,'reason','ai_budget_assistant_poster_limit','limit',cap,'used',used);end if;
 insert into public.assistant_poster_slots(item_id,assistant_id) values(p_item,actor) returning id into slot;
 return jsonb_build_object('allowed',true,'id',slot,'limit',cap,'used',used+1);
end;$$;
create function public.finish_assistant_poster(p_id uuid,p_state text) returns boolean language plpgsql security invoker set search_path='' as $$
begin
 if p_state not in('succeeded','failed','unknown') then return false;end if;
 update public.assistant_poster_slots set state=p_state where id=p_id and state='reserved';return found;
end;$$;
create function public.assistant_poster_quota_status() returns jsonb language sql stable security invoker set search_path='' as $$
 select jsonb_build_object('daily_limit',p.daily_limit,'assistants',coalesce((select jsonb_agg(jsonb_build_object('id',a.telegram_user_id,'used',public.assistant_poster_used(a.telegram_user_id,date_trunc('day',now() at time zone 'Asia/Tehran') at time zone 'Asia/Tehran'))) from public.telegram_assistants a where a.active),'[]'::jsonb)) from public.assistant_poster_quota_policy p where id=true;
$$;
create function public.set_assistant_poster_quota(p_limit integer,p_actor text) returns boolean language plpgsql security invoker set search_path='' as $$
begin
 if p_limit is null or p_limit<0 or p_limit>500 then return false;end if;
 update public.assistant_poster_quota_policy set daily_limit=p_limit where id=true;
 insert into public.bot_activity(event_type,actor,details) values('poster_quota_updated',p_actor,jsonb_build_object('daily_limit',p_limit));return true;
end;$$;
revoke all on function public.assistant_poster_used(bigint,timestamptz),public.reserve_assistant_poster(uuid),public.finish_assistant_poster(uuid,text),public.assistant_poster_quota_status(),public.set_assistant_poster_quota(integer,text) from public,anon,authenticated;
grant execute on function public.assistant_poster_used(bigint,timestamptz),public.reserve_assistant_poster(uuid),public.finish_assistant_poster(uuid,text),public.assistant_poster_quota_status(),public.set_assistant_poster_quota(integer,text) to service_role;
;

