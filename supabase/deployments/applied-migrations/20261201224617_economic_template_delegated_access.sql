-- Applied production migration 20261201224617: economic_template_delegated_access
-- Historical schema record; do not replay automatically on production.
alter table public.telegram_assistants add column can_manage_economic_template boolean not null default false;
comment on column public.telegram_assistants.can_manage_economic_template is 'Owner-delegated editing of shared economic template. Does not restrict rendering with the active template.';
create function public.set_economic_template_access(p_actor bigint,p_target bigint,p_allow boolean,p_owner boolean default false) returns jsonb language plpgsql security invoker set search_path='' as $$
begin
 if p_owner is distinct from true or p_actor<=0 or p_target<=0 or p_actor=p_target or p_allow is null then return jsonb_build_object('updated',false);end if;
 perform pg_advisory_xact_lock(p_target);
 update public.telegram_assistants set can_manage_economic_template=p_allow,updated_at=now() where telegram_user_id=p_target and active;
 if not found then return jsonb_build_object('updated',false);end if;
 if not p_allow then update public.economic_template_drafts set state='cancelled' where actor_id=p_target and state in('awaiting','processing','review');end if;
 insert into public.bot_activity(event_type,actor,details) values('economic_template_access_changed','telegram:'||p_actor,jsonb_build_object('assistant_id',p_target,'allowed',p_allow));
 return jsonb_build_object('updated',true,'allowed',p_allow);
end;$$;
revoke all on function public.set_economic_template_access(bigint,bigint,boolean,boolean) from public,anon,authenticated;
grant execute on function public.set_economic_template_access(bigint,bigint,boolean,boolean) to service_role;
-- Owner status is asserted only by the authenticated server handler, never by a client.
drop function public.activate_economic_template(bigint,text);
create function public.activate_economic_template(p_actor bigint,p_token text,p_owner boolean default false) returns jsonb language plpgsql security invoker set search_path='' as $$
declare d public.economic_template_drafts%rowtype; current_revision integer; new_revision integer;
begin
 perform pg_advisory_xact_lock(p_actor);
 if p_owner is distinct from true and not exists(select 1 from public.telegram_assistants where telegram_user_id=p_actor and active and can_manage_economic_template) then return jsonb_build_object('applied',false,'reason','permission_denied');end if;
 perform pg_advisory_xact_lock(728194207);
 select * into d from public.economic_template_drafts where actor_id=p_actor and token=p_token and state='review' and expires_at>now() for update;
 if not found or d.spec is null then return jsonb_build_object('applied',false);end if;
 select revision into current_revision from public.economic_poster_template where id=true;
 if coalesce(current_revision,0)<>d.base_revision then return jsonb_build_object('applied',false,'reason','stale');end if;
 new_revision:=coalesce(current_revision,0)+1;
 insert into public.economic_poster_template(id,spec,revision,updated_by) values(true,d.spec,new_revision,p_actor)
 on conflict(id) do update set spec=excluded.spec,revision=excluded.revision,updated_by=p_actor,updated_at=now();
 update public.economic_template_drafts set state='applied' where actor_id=p_actor and token=p_token;
 insert into public.bot_activity(event_type,actor,details) values('economic_template_activated','telegram:'||p_actor,jsonb_build_object('revision',new_revision));
 return jsonb_build_object('applied',true,'revision',new_revision);
end;$$;
revoke all on function public.activate_economic_template(bigint,text,boolean) from public,anon,authenticated;
grant execute on function public.activate_economic_template(bigint,text,boolean) to service_role;

create or replace function public.revoke_assistant_access(p_actor bigint,p_target bigint) returns boolean language plpgsql security invoker set search_path='' as $$
begin
 perform pg_catalog.pg_advisory_xact_lock(p_target);
 update public.telegram_assistant_invitations set status='cancelled' where candidate_id=p_target and status='pending';
 update public.telegram_assistants set active=false,can_manage_economic_template=false,revoked_by=p_actor,updated_at=now() where telegram_user_id=p_target;
 update public.economic_template_drafts set state='cancelled' where actor_id=p_target and state in('awaiting','processing','review');
 return true;
end;$$;
revoke all on function public.revoke_assistant_access(bigint,bigint) from public,anon,authenticated;
grant execute on function public.revoke_assistant_access(bigint,bigint) to service_role;
update public.economic_template_drafts set state='cancelled' where actor_id in(select telegram_user_id from public.telegram_assistants) and state in('awaiting','processing','review');
;

