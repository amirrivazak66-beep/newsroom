create table public.economic_poster_template(
 id boolean primary key default true check(id),
 spec jsonb not null,
 revision integer not null check(revision>0),
 updated_by bigint not null,
 updated_at timestamptz not null default now()
);
create table public.economic_template_drafts(
 actor_id bigint primary key,
 token text not null check(token~'^[a-f0-9]{12}$'),
 state text not null check(state in('awaiting','processing','review','applied','cancelled','failed')),
 spec jsonb,
 base_revision integer not null default 0,
 prompt_message_id bigint,
 expires_at timestamptz not null
);
alter table public.economic_poster_template enable row level security;
alter table public.economic_template_drafts enable row level security;
revoke all on public.economic_poster_template,public.economic_template_drafts from public,anon,authenticated;
grant all on public.economic_poster_template,public.economic_template_drafts to service_role;
create policy economic_template_service_only on public.economic_poster_template for all to service_role using(true) with check(true);
create policy economic_draft_service_only on public.economic_template_drafts for all to service_role using(true) with check(true);
create function public.activate_economic_template(p_actor bigint,p_token text) returns jsonb language plpgsql security invoker set search_path='' as $$
declare d public.economic_template_drafts%rowtype; current_revision integer; new_revision integer;
begin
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
revoke all on function public.activate_economic_template(bigint,text) from public,anon,authenticated;
grant execute on function public.activate_economic_template(bigint,text) to service_role;
