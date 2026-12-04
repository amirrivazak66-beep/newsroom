-- One common pool, no actor-specific override. A reserved job never consumes a second slot.
create table public.long_subtitle_daily_slots(
 job_id uuid primary key references public.video_persian_jobs(id),
 usage_day date not null,actor_id bigint not null,created_at timestamptz not null default now()
);
alter table public.long_subtitle_daily_slots enable row level security;
revoke all on public.long_subtitle_daily_slots from public,anon,authenticated;
grant select,insert on public.long_subtitle_daily_slots to service_role;
create policy long_subtitle_service_only on public.long_subtitle_daily_slots for all to service_role using(true) with check(true);
create index long_subtitle_day_idx on public.long_subtitle_daily_slots(usage_day);
-- Count existing work conservatively; previous paid/unknown attempts are never erased.
insert into public.long_subtitle_daily_slots(job_id,usage_day,actor_id,created_at)
 select id,(created_at at time zone 'Asia/Tehran')::date,actor_id,created_at from public.video_persian_jobs where duration>90 and transcript is not null;
create function public.reserve_long_subtitle_slot(p_job uuid,p_duration numeric) returns jsonb language plpgsql security invoker set search_path='' as $$
declare j public.video_persian_jobs%rowtype;d date:=(now() at time zone 'Asia/Tehran')::date;c integer;
begin
 if p_duration is null or p_duration<=0 or p_duration>180 then return jsonb_build_object('allowed',false,'reason','video_duration_invalid');end if;
 select * into j from public.video_persian_jobs where id=p_job for update;
 if not found or j.state not in('transcribing','translating','rendering') then return jsonb_build_object('allowed',false,'reason','video_job_unavailable');end if;
 if p_duration<=90 then return jsonb_build_object('allowed',true,'counted',false);end if;
 perform pg_advisory_xact_lock(728194208);
 if exists(select 1 from public.long_subtitle_daily_slots where job_id=p_job) then return jsonb_build_object('allowed',true,'reused',true);end if;
 select count(*) into c from public.long_subtitle_daily_slots where usage_day=d;
 if c>=3 then return jsonb_build_object('allowed',false,'reason','video_long_shared_daily_limit','used',c,'limit',3,'day',d);end if;
 insert into public.long_subtitle_daily_slots(job_id,usage_day,actor_id) values(j.id,d,j.actor_id);
 return jsonb_build_object('allowed',true,'used',c+1,'limit',3,'day',d);
end;$$;
revoke all on function public.reserve_long_subtitle_slot(uuid,numeric) from public,anon,authenticated;
grant execute on function public.reserve_long_subtitle_slot(uuid,numeric) to service_role;
create function public.video_transcript_is_persian(t jsonb) returns boolean language sql immutable security invoker set search_path='' as $$
 select lower(coalesce(t->>'language','')) in('fa','fas','persian','farsi','فارسی') or
 (length(regexp_replace(coalesce(t->>'text',''),'[^آ-ی]','','g'))>0 and length(regexp_replace(coalesce(t->>'text',''),'[^آ-ی]','','g'))>length(regexp_replace(coalesce(t->>'text',''),'[^[:alpha:]]','','g'))*0.2)
$$;
revoke all on function public.video_transcript_is_persian(jsonb) from public,anon,authenticated;
grant execute on function public.video_transcript_is_persian(jsonb) to service_role;
alter function public.apply_video_persian(bigint,uuid,boolean) rename to apply_video_persian_before_language_policy;
create function public.apply_video_persian(p_actor bigint,p_job uuid,p_owner boolean default false) returns jsonb language plpgsql security invoker set search_path='' as $$
begin
 if not p_owner and exists(select 1 from public.video_persian_jobs where id=p_job and actor_id=p_actor and public.video_transcript_is_persian(transcript)) then return jsonb_build_object('error','video_persian_manager_only');end if;
 return public.apply_video_persian_before_language_policy(p_actor,p_job,p_owner);
end;$$;
revoke all on function public.apply_video_persian(bigint,uuid,boolean) from public,anon,authenticated;
grant execute on function public.apply_video_persian(bigint,uuid,boolean) to service_role;
create or replace function public.confirm_video_persian(p_actor bigint,p_job uuid,p_owner boolean default false) returns boolean language plpgsql security invoker set search_path='' as $$
begin
 if not p_owner and not exists(select 1 from public.telegram_assistants where telegram_user_id=p_actor and active) then return false;end if;
 update public.video_persian_jobs set state='queued',error_code=null,updated_at=now() where id=p_job and actor_id=p_actor and (state='confirm' or state='failed' and error_code='video_long_shared_daily_limit');return found;
end;$$;
