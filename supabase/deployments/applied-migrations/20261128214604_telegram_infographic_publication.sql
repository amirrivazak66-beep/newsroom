-- Applied production migration 20261128214604: telegram_infographic_publication
-- Historical schema record; do not replay automatically on production.
create table public.telegram_infographic_publications (
 id uuid primary key default gen_random_uuid(),item_id uuid not null references public.news_items(id),
 image_url text not null check(image_url ~ '^https://gtbrkufbsllbosdyogfx[.]supabase[.]co/storage/v1/object/public/radin-graphics/infographics/[a-f0-9-]+[.]jpg$'),
 caption text not null check(length(caption) between 1 and 4096),
 channel_id text not null check(channel_id ~ '^(@[A-Za-z0-9_]{5,32}|-100[0-9]+)$'),
 created_by bigint not null,state text not null default 'pending' check(state in ('pending','sending','sent','failed','unknown')),
 attempt_token uuid,telegram_message_id bigint,last_error text,created_at timestamptz not null default now(),updated_at timestamptz not null default now(),
 unique(image_url,channel_id)
);
alter table public.telegram_infographic_publications enable row level security;
revoke all on public.telegram_infographic_publications from public,anon,authenticated;
grant select,insert,update on public.telegram_infographic_publications to service_role;
create policy infographic_publication_backend_only on public.telegram_infographic_publications for all to service_role using(true) with check(true);
create function public.register_infographic_publication(p_item uuid,p_image text,p_caption text,p_channel text,p_actor bigint) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare r public.telegram_infographic_publications%rowtype;
begin
 insert into public.telegram_infographic_publications(item_id,image_url,caption,channel_id,created_by) values(p_item,p_image,p_caption,p_channel,p_actor) on conflict(image_url,channel_id) do nothing;
 select * into r from public.telegram_infographic_publications where image_url=p_image and channel_id=p_channel;
 return jsonb_build_object('id',r.id,'channel_id',r.channel_id,'state',r.state);
end $$;
create function public.claim_infographic_publication(p_id uuid) returns setof public.telegram_infographic_publications
language plpgsql security invoker set search_path='' as $$
begin
 return query update public.telegram_infographic_publications set state='sending',attempt_token=gen_random_uuid(),last_error=null,updated_at=now() where id=p_id and state in ('pending','failed') returning *;
end $$;
revoke all on function public.register_infographic_publication(uuid,text,text,text,bigint),public.claim_infographic_publication(uuid) from public,anon,authenticated;
grant execute on function public.register_infographic_publication(uuid,text,text,text,bigint),public.claim_infographic_publication(uuid) to service_role;
;

