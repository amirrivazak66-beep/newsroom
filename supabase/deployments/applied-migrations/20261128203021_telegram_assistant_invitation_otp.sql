-- Applied production migration 20261128203021: telegram_assistant_invitation_otp
-- Historical schema record; do not replay automatically on production.
create table public.telegram_assistant_invitations (
 id uuid primary key default gen_random_uuid(),
 request_key text not null unique,
 token_hash text not null unique check (token_hash ~ '^[a-f0-9]{64}$'),
 owner_id bigint not null check(owner_id > 0),
 candidate_id bigint,
 otp_hash text check(otp_hash ~ '^[a-f0-9]{64}$'),
 status text not null default 'open' check(status in ('open','pending','used','cancelled','locked')),
 attempts integer not null default 0 check(attempts between 0 and 5),
 created_at timestamptz not null default now(),
 expires_at timestamptz not null default (now()+interval '10 minutes'),
 consumed_at timestamptz,
 check(status not in ('pending','used','locked') or (candidate_id > 0 and otp_hash is not null))
);
create index telegram_assistant_pending_candidate on public.telegram_assistant_invitations(candidate_id,created_at desc) where status='pending';
alter table public.telegram_assistant_invitations enable row level security;
revoke all on public.telegram_assistant_invitations from public,anon,authenticated;
grant select,insert,update on public.telegram_assistant_invitations to service_role;
create policy assistant_invites_backend_only on public.telegram_assistant_invitations for all to service_role using(true) with check(true);

create function public.create_assistant_invitation(p_owner bigint,p_key text,p_token_hash text) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare r public.telegram_assistant_invitations%rowtype;
begin
 perform pg_catalog.pg_advisory_xact_lock(p_owner);
 select * into r from public.telegram_assistant_invitations where request_key=p_key;
 if found then
  if r.owner_id<>p_owner or r.token_hash<>p_token_hash then return jsonb_build_object('status','invalid'); end if;
  return jsonb_build_object('status',r.status,'id',r.id,'expires_at',r.expires_at);
 end if;
 if (select count(*) from public.telegram_assistant_invitations where owner_id=p_owner and created_at>now()-interval '1 hour')>=10 then return jsonb_build_object('status','rate_limited'); end if;
 insert into public.telegram_assistant_invitations(owner_id,request_key,token_hash) values(p_owner,p_key,p_token_hash) returning * into r;
 return jsonb_build_object('status','open','id',r.id,'expires_at',r.expires_at);
end $$;

create function public.bind_assistant_invitation(p_token_hash text,p_candidate bigint,p_otp_hash text) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare r public.telegram_assistant_invitations%rowtype;
begin
 if p_candidate<=0 then return jsonb_build_object('status','invalid'); end if;
 perform pg_catalog.pg_advisory_xact_lock(p_candidate);
 select * into r from public.telegram_assistant_invitations where token_hash=p_token_hash for update;
 if not found or r.expires_at<=now() then return jsonb_build_object('status','expired'); end if;
 if r.status='pending' and r.candidate_id=p_candidate then return jsonb_build_object('status','already_pending'); end if;
 if r.status<>'open' or r.owner_id=p_candidate then return jsonb_build_object('status','unavailable'); end if;
 -- A new invitation replaces this candidate's previous pending challenge.
 update public.telegram_assistant_invitations set status='cancelled' where candidate_id=p_candidate and status='pending';
 update public.telegram_assistant_invitations set candidate_id=p_candidate,otp_hash=p_otp_hash,status='pending' where id=r.id;
 return jsonb_build_object('status','pending','id',r.id,'owner_id',r.owner_id,'expires_at',r.expires_at);
end $$;

create function public.verify_assistant_invitation(p_id uuid,p_candidate bigint,p_otp_hash text) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare r public.telegram_assistant_invitations%rowtype;
begin
 perform pg_catalog.pg_advisory_xact_lock(p_candidate);
 select * into r from public.telegram_assistant_invitations where id=p_id for update;
 if not found or r.candidate_id is distinct from p_candidate or r.status<>'pending' or r.expires_at<=now() then return jsonb_build_object('status','unavailable'); end if;
 if r.attempts>=5 then return jsonb_build_object('status','locked'); end if;
 if r.otp_hash is distinct from p_otp_hash then
  update public.telegram_assistant_invitations set attempts=attempts+1,status=case when attempts+1>=5 then 'locked' else 'pending' end where id=r.id;
  return jsonb_build_object('status',case when r.attempts+1>=5 then 'locked' else 'wrong' end,'remaining',4-r.attempts);
 end if;
 insert into public.telegram_assistants(telegram_user_id,active,created_by,updated_at,revoked_by) values(p_candidate,true,r.owner_id,now(),null)
 on conflict(telegram_user_id) do update set active=true,created_by=excluded.created_by,updated_at=now(),revoked_by=null;
 update public.telegram_assistant_invitations set status='used',consumed_at=now() where id=r.id;
 return jsonb_build_object('status','verified','owner_id',r.owner_id);
end $$;
revoke all on function public.create_assistant_invitation(bigint,text,text),public.bind_assistant_invitation(text,bigint,text),public.verify_assistant_invitation(uuid,bigint,text) from public,anon,authenticated;
grant execute on function public.create_assistant_invitation(bigint,text,text),public.bind_assistant_invitation(text,bigint,text),public.verify_assistant_invitation(uuid,bigint,text) to service_role;

create function public.revoke_assistant_access(p_actor bigint,p_target bigint) returns boolean
language plpgsql security invoker set search_path='' as $$
begin
 perform pg_catalog.pg_advisory_xact_lock(p_target);
 update public.telegram_assistant_invitations set status='cancelled' where candidate_id=p_target and status='pending';
 update public.telegram_assistants set active=false,revoked_by=p_actor,updated_at=now() where telegram_user_id=p_target;
 return true;
end $$;
revoke all on function public.revoke_assistant_access(bigint,bigint) from public,anon,authenticated;
grant execute on function public.revoke_assistant_access(bigint,bigint) to service_role;
;

