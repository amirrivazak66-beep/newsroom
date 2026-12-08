-- Candidate only. Do not opt new items into this gate until the reviewed desk adapters are wired.
alter table public.news_items add column if not exists radin_desk_required boolean not null default false;
create table if not exists public.radin_desk_files(
 item_id uuid not null references public.news_items(id) on delete cascade,
 revision integer not null check(revision>=1),
 origin text not null check(origin in('telegram_forward','instagram_import','submitted_link')),
 source_identity text not null check(length(source_identity) between 1 and 320),
 stage text not null default 'intake' check(stage in('intake','read','research','write','lab','editor')),
 updated_at timestamptz not null default now(),primary key(item_id,revision)
);
create table if not exists public.radin_desk_receipts(
 item_id uuid not null,revision integer not null,
 stage text not null check(stage in('read','research','write','lab','editor')),
 actor text not null check(length(actor) between 1 and 160),
 actor_kind text not null check(actor_kind in('reader','verifier','writer','lab','human_editor')),
 manifest jsonb not null check(jsonb_typeof(manifest)='object'),
 created_at timestamptz not null default now(),
 primary key(item_id,revision,stage),
 foreign key(item_id,revision) references public.radin_desk_files(item_id,revision) on delete cascade
);
alter table public.radin_desk_files enable row level security;
alter table public.radin_desk_receipts enable row level security;
revoke all on public.radin_desk_files,public.radin_desk_receipts from public,anon,authenticated;
grant select,insert,update on public.radin_desk_files to service_role;
grant select,insert on public.radin_desk_receipts to service_role;

-- Explicit opt-in used by a reviewed intake adapter; the migration alone does not enroll any stories.
create or replace function public.radin_register_desk(p_id uuid,p_revision integer,p_origin text,p_source text)
returns boolean language plpgsql security invoker set search_path='' as $$
declare item public.news_items%rowtype;
begin
 select * into item from public.news_items where id=p_id for update;
 if not found or item.published or item.editorial_revision<>p_revision or item.review_status<>'pending'
  or item.publication_state<>'idle' or item.scheduled_at is not null then return false;end if;
 insert into public.radin_desk_files(item_id,revision,origin,source_identity) values(p_id,p_revision,p_origin,p_source)
  on conflict(item_id,revision) do nothing;
 update public.news_items set radin_desk_required=true where id=p_id and not radin_desk_required;
 return true;
end;$$;
revoke all on function public.radin_register_desk(uuid,integer,text,text) from public,anon,authenticated;
grant execute on function public.radin_register_desk(uuid,integer,text,text) to service_role;

-- Server-side authorization must already have checked the staff identity. Never call this RPC from a model/client.
create or replace function public.radin_record_desk_stage(p_id uuid,p_revision integer,p_stage text,p_actor text,p_actor_kind text,p_manifest jsonb)
returns boolean language plpgsql security invoker set search_path='' as $$
declare item public.news_items%rowtype; cur text; wanted text; writer jsonb; lab jsonb;
begin
 select * into item from public.news_items where id=p_id for update;
 if not found or item.published or item.editorial_revision<>p_revision or not item.radin_desk_required or item.review_status='rejected'
   or item.publication_state<>'idle' or item.scheduled_at is not null then return false;end if;
 select stage into cur from public.radin_desk_files where item_id=p_id and revision=p_revision for update;
 wanted:=case cur when 'intake' then 'read' when 'read' then 'research' when 'research' then 'write' when 'write' then 'lab' when 'lab' then 'editor' end;
 if wanted is null or wanted is distinct from p_stage or jsonb_typeof(p_manifest) is distinct from 'object' then return false;end if;
 if p_actor_kind is distinct from (case p_stage when 'read' then 'reader' when 'research' then 'verifier' when 'write' then 'writer' when 'lab' then 'lab' else 'human_editor' end) then return false;end if;
 if p_stage='research' and (p_manifest->>'checked' is distinct from 'true' or jsonb_typeof(p_manifest->'claims') is distinct from 'array' or jsonb_typeof(p_manifest->'sources') is distinct from 'array') then return false;end if;
 if p_stage='write' and coalesce(p_manifest->>'contentHash','') !~ '^[a-f0-9]{64}$' then return false;end if;
 if p_stage in ('lab','editor') then
  select manifest into writer from public.radin_desk_receipts where item_id=p_id and revision=p_revision and stage='write';
  if writer is null or p_manifest->>'contentHash' is distinct from writer->>'contentHash' then return false;end if;
 end if;
 if p_stage='lab' and (p_manifest->>'outputCount' is distinct from '1' or p_manifest->>'format' is distinct from 'telegram_4_5'
  or p_manifest->>'redrawn' is distinct from 'true' or p_manifest->>'logoClear' is distinct from 'true' or p_manifest->>'textInBounds' is distinct from 'true'
  or p_manifest->>'sourceNumbersPreserved' is distinct from 'true' or p_manifest->>'rightsChecked' is distinct from 'true'
  or coalesce(p_manifest->>'assetHash','') !~ '^[a-f0-9]{64}$') then return false;end if;
 if p_stage='editor' then
  select manifest into lab from public.radin_desk_receipts where item_id=p_id and revision=p_revision and stage='lab';
  if lab is null or p_actor !~ '^telegram:[0-9]+$' or p_manifest->>'explicit' is distinct from 'true'
   or item.final_payload_hash is null or p_manifest->>'payloadHash' is distinct from item.final_payload_hash
   or p_manifest->>'assetHash' is distinct from lab->>'assetHash' then return false;end if;
 end if;
 insert into public.radin_desk_receipts(item_id,revision,stage,actor,actor_kind,manifest)
  values(p_id,p_revision,p_stage,p_actor,p_actor_kind,p_manifest);
 update public.radin_desk_files set stage=p_stage,updated_at=now() where item_id=p_id and revision=p_revision;
 return true;
end;$$;
revoke all on function public.radin_record_desk_stage(uuid,integer,text,text,text,jsonb) from public,anon,authenticated;
grant execute on function public.radin_record_desk_stage(uuid,integer,text,text,text,jsonb) to service_role;

create or replace function public.radin_desk_ready(p_id uuid,p_revision integer,p_hash text)
returns boolean language sql stable security definer set search_path='' as $$
 select p_hash is not null and exists(
  select 1 from public.radin_desk_files f join public.radin_desk_receipts r using(item_id,revision)
  where f.item_id=p_id and f.revision=p_revision and f.stage='editor' and r.stage='editor'
   and r.actor_kind='human_editor' and r.manifest->>'explicit'='true' and r.manifest->>'payloadHash'=p_hash
   and (select count(*) from public.radin_desk_receipts allr where allr.item_id=f.item_id and allr.revision=f.revision)=5
 );
$$;
revoke all on function public.radin_desk_ready(uuid,integer,text) from public,anon,authenticated;
grant execute on function public.radin_desk_ready(uuid,integer,text) to service_role;

create or replace function public.radin_desk_publish_guard()
returns trigger language plpgsql security definer set search_path='' as $$
begin
 if tg_op='UPDATE' and old.radin_desk_required and not new.radin_desk_required then raise exception 'radin_desk_cannot_be_bypassed';end if;
 if new.radin_desk_required and (new.scheduled_at is not null or new.published
  or new.review_status in('approved','publishing') or new.publication_state in ('claimed','sending','sent'))
  and not public.radin_desk_ready(new.id,new.editorial_revision,new.final_payload_hash) then raise exception 'radin_desk_approval_required';end if;
 return new;
end;$$;
drop trigger if exists zz_radin_desk_gate on public.news_items;
create trigger zz_radin_desk_gate before insert or update on public.news_items for each row execute function public.radin_desk_publish_guard();
revoke all on function public.radin_desk_publish_guard() from public,anon,authenticated;

create or replace function public.radin_desk_attempt_guard()
returns trigger language plpgsql security definer set search_path='' as $$
declare item public.news_items%rowtype;
begin
 if tg_op='UPDATE' and new.state not in ('claimed','sending') then return new;end if;
 select * into item from public.news_items where id=new.item_id;
 if item.radin_desk_required and (new.revision<>item.editorial_revision or not public.radin_desk_ready(item.id,new.revision,item.final_payload_hash))
  then raise exception 'radin_desk_approval_required';end if;
 return new;
end;$$;
drop trigger if exists radin_desk_attempt_gate on public.publication_attempts;
create trigger radin_desk_attempt_gate before insert or update of state,revision on public.publication_attempts for each row execute function public.radin_desk_attempt_guard();
revoke all on function public.radin_desk_attempt_guard() from public,anon,authenticated;
