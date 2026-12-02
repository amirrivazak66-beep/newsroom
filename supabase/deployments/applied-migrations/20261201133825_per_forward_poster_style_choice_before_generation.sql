-- Applied production migration 20261201133825: per_forward_poster_style_choice_before_generation
-- Historical schema record; do not replay automatically on production.
alter table public.news_items drop constraint news_items_poster_style_check;
alter table public.news_items add constraint news_items_poster_style_check check(poster_style in('pending','economic','creative'));
alter table public.news_items add column poster_choice_token text not null default substr(replace(gen_random_uuid()::text,'-',''),1,12) check(poster_choice_token~'^[a-f0-9]{12}$');
CREATE OR REPLACE FUNCTION public.claim_radin_preview()
 RETURNS SETOF radin_preview_jobs
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare attempt_cap integer;
begin
 select max_retries+1 into attempt_cap from public.ai_budget_policy where id=true;
  -- One renderer at a time across every Edge Function instance.
  perform pg_catalog.pg_advisory_xact_lock(728194206);
  update public.radin_preview_jobs set state=case when attempts>=attempt_cap then 'failed' else 'queued' end,
    available_at=now(),locked_at=null,lease_token=null,last_error='Processing lease expired',updated_at=now()
    where state='processing' and locked_at<now()-interval '5 minutes';
  update public.radin_preview_jobs set state='failed',last_error='Retry limit reached',updated_at=now() where state='queued' and attempts>=attempt_cap;
  if exists(select 1 from public.radin_preview_jobs where state='processing') then return; end if;
  -- Remove jobs for news that was rejected/deleted/published while waiting.
  update public.radin_preview_jobs j set state='complete',updated_at=now()
    where j.state='queued' and not exists(select 1 from public.news_items n where n.id=j.item_id and not n.published and n.review_status<>'rejected' and n.poster_style in('economic','creative'));
  return query update public.radin_preview_jobs set state='processing',attempts=attempts+1,
    locked_at=clock_timestamp(),lease_token=gen_random_uuid(),updated_at=now()
    where item_id=(select item_id from public.radin_preview_jobs where state='queued' and available_at<=now()
      order by requested_at desc,item_id desc limit 1 for update skip locked)
    returning *;
end;
$function$;
CREATE OR REPLACE FUNCTION public.enqueue_radin_preview(p_item_id uuid, p_chat_id bigint)
 RETURNS boolean
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
begin
  if not exists(select 1 from public.news_items where id=p_item_id and published=false and review_status<>'rejected' and telegram_chat_id=p_chat_id and poster_style in('economic','creative')) then return false; end if;
  insert into public.radin_preview_jobs(item_id,chat_id) values(p_item_id,p_chat_id)
  on conflict(item_id) do update set
    state=case when radin_preview_jobs.state='processing' then 'processing' else 'queued' end,
    attempts=case when radin_preview_jobs.state='processing' then radin_preview_jobs.attempts else 0 end,
    requested_at=clock_timestamp(),available_at=now(),last_error=null,updated_at=now();
  return true;
end;
$function$;
create function public.choose_radin_poster(p_item_id uuid,p_actor bigint,p_token text,p_style text) returns jsonb language plpgsql security invoker set search_path='' as $$
declare chosen uuid;
begin
 if p_style not in('economic','creative') or p_token!~'^[a-f0-9]{12}$' then return jsonb_build_object('selected',false);end if;
 update public.news_items set poster_style=p_style,telegram_generate_graphic=true,pending_graphic_prompt=null,updated_at=now()
 where id=p_item_id and not published and review_status<>'rejected' and telegram_chat_id=p_actor and poster_style='pending' and poster_choice_token=p_token returning id into chosen;
 if chosen is null then return jsonb_build_object('selected',false);end if;
 if public.enqueue_radin_preview(chosen,p_actor) is distinct from true then raise exception 'poster_enqueue_failed';end if;
 insert into public.bot_activity(item_id,event_type,actor,details) values(chosen,'poster_style_selected','telegram:'||p_actor,jsonb_build_object('style',p_style));
 return jsonb_build_object('selected',true,'queued',true,'style',p_style);
end;$$;
revoke all on function public.choose_radin_poster(uuid,bigint,text,text) from public,anon,authenticated;
grant execute on function public.choose_radin_poster(uuid,bigint,text,text) to service_role;

;

