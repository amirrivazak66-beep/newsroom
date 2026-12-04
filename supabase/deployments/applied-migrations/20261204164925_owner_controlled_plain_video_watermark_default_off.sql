create table public.plain_video_watermark_preferences(
 actor_id bigint primary key check(actor_id>0),enabled boolean not null default false,
 updated_by bigint not null,updated_at timestamptz not null default now()
);
alter table public.plain_video_watermark_preferences enable row level security;
revoke all on public.plain_video_watermark_preferences from public,anon,authenticated;
grant select,insert,update on public.plain_video_watermark_preferences to service_role;
create policy plain_video_watermark_service_only on public.plain_video_watermark_preferences for all to service_role using(true) with check(true);
create function public.set_plain_video_watermark(p_actor bigint,p_owner boolean,p_target bigint,p_enabled boolean) returns jsonb language plpgsql security invoker set search_path='' as $$
begin
 if p_owner is distinct from true or p_actor is null or p_actor<=0 then return jsonb_build_object('error','manager_required');end if;
 if p_enabled is null or p_target is null or (p_target<>p_actor and not exists(select 1 from public.telegram_assistants where telegram_user_id=p_target and active)) then return jsonb_build_object('error','target_unavailable');end if;
 insert into public.plain_video_watermark_preferences(actor_id,enabled,updated_by) values(p_target,p_enabled,p_actor)
 on conflict(actor_id) do update set enabled=excluded.enabled,updated_by=excluded.updated_by,updated_at=now();
 insert into public.bot_activity(event_type,actor,details) values('plain_video_watermark_setting','telegram:'||p_actor,jsonb_build_object('target_actor',p_target,'enabled',p_enabled));
 return jsonb_build_object('ok',true,'target_actor',p_target,'enabled',p_enabled);
end;$$;
revoke all on function public.set_plain_video_watermark(bigint,boolean,bigint,boolean) from public,anon,authenticated;
grant execute on function public.set_plain_video_watermark(bigint,boolean,bigint,boolean) to service_role;
