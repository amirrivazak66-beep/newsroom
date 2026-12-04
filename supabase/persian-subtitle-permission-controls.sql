create table public.persian_subtitle_permissions(
 actor_id bigint primary key check(actor_id>0),enabled boolean not null default false,
 updated_by bigint not null,updated_at timestamptz not null default now()
);
alter table public.persian_subtitle_permissions enable row level security;
revoke all on public.persian_subtitle_permissions from public,anon,authenticated;
grant select,insert,update on public.persian_subtitle_permissions to service_role;
create policy persian_subtitle_service_only on public.persian_subtitle_permissions for all to service_role using(true) with check(true);
create function public.set_persian_subtitle_permission(p_actor bigint,p_owner boolean,p_target bigint,p_enabled boolean) returns jsonb language plpgsql security invoker set search_path='' as $$
begin
 if p_owner is distinct from true or p_actor is null or p_actor<=0 then return jsonb_build_object('error','manager_required');end if;
 if p_enabled is null or p_target is null or (p_target<>p_actor and not exists(select 1 from public.telegram_assistants where telegram_user_id=p_target and active)) then return jsonb_build_object('error','target_unavailable');end if;
 insert into public.persian_subtitle_permissions(actor_id,enabled,updated_by) values(p_target,p_enabled,p_actor)
 on conflict(actor_id) do update set enabled=excluded.enabled,updated_by=excluded.updated_by,updated_at=now();
 insert into public.bot_activity(event_type,actor,details) values('persian_subtitle_permission_setting','telegram:'||p_actor,jsonb_build_object('target_actor',p_target,'enabled',p_enabled));
 return jsonb_build_object('ok',true,'target_actor',p_target,'enabled',p_enabled);
end;$$;
revoke all on function public.set_persian_subtitle_permission(bigint,boolean,bigint,boolean) from public,anon,authenticated;
grant execute on function public.set_persian_subtitle_permission(bigint,boolean,bigint,boolean) to service_role;

create or replace function public.apply_video_persian(p_actor bigint,p_job uuid,p_owner boolean default false) returns jsonb language plpgsql security invoker set search_path='' as $$
begin
 if exists(select 1 from public.video_persian_jobs where id=p_job and actor_id=p_actor and public.video_transcript_is_persian(transcript)) and not coalesce((select enabled from public.persian_subtitle_permissions where actor_id=p_actor),p_owner,false) then return jsonb_build_object('error','video_persian_manager_only');end if;
 return public.apply_video_persian_before_language_policy(p_actor,p_job,p_owner);
end;$$;
create or replace function public.confirm_video_persian(p_actor bigint,p_job uuid,p_owner boolean default false) returns boolean language plpgsql security invoker set search_path='' as $$
begin
 if not p_owner and not exists(select 1 from public.telegram_assistants where telegram_user_id=p_actor and active) then return false;end if;
 update public.video_persian_jobs set state='queued',error_code=null,updated_at=now() where id=p_job and actor_id=p_actor and (state='confirm' or state='failed' and error_code='video_long_shared_daily_limit' or state='failed' and error_code='video_persian_manager_only' and coalesce((select enabled from public.persian_subtitle_permissions where actor_id=p_actor),p_owner,false));return found;
end;$$;
