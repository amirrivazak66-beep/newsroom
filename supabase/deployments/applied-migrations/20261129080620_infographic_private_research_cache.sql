-- Applied production migration 20261129080620: infographic_private_research_cache
-- Historical schema record; do not replay automatically on production.
create table public.infographic_research_cache (
 fingerprint text not null check(fingerprint ~ '^[a-f0-9]{32}$'),
 item_id uuid not null references public.news_items(id),
 research jsonb not null check(jsonb_typeof(research)='object' and research ? 'points' and research ? 'sources' and jsonb_typeof(research->'points')='array' and jsonb_typeof(research->'sources')='array'),
 created_at timestamptz not null default now(),updated_at timestamptz not null default now(),primary key(item_id,fingerprint)
);
alter table public.infographic_research_cache enable row level security;
revoke all on public.infographic_research_cache from public,anon,authenticated;
grant select,insert,update on public.infographic_research_cache to service_role;
create policy infographic_research_cache_backend_only on public.infographic_research_cache for all to service_role using(true) with check(true);
notify pgrst,'reload schema';
;

