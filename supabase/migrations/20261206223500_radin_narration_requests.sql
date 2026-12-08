-- Draft: apply only together with the private Telegram narration worker rollout.
create table public.radin_narration_requests (
  id uuid primary key,
  actor text not null check (actor ~ '^[1-9][0-9]{0,15}$'),
  job_id uuid not null references public.video_persian_jobs(id) on delete cascade,
  source_revision integer not null check (source_revision >= 0),
  style_revision integer not null check (style_revision >= 0),
  source_hash text not null check (source_hash ~ '^[a-f0-9]{64}$'),
  characters integer not null check (characters between 1 and 4800),
  provider text not null check (provider ~ '^[a-zA-Z0-9][a-zA-Z0-9._-]{0,62}$'),
  voice text not null check (voice ~ '^[a-zA-Z0-9][a-zA-Z0-9._-]{0,62}$'),
  max_toman bigint not null check (max_toman between 0 and 9007199254740991),
  tariff_version text not null check (tariff_version ~ '^[a-zA-Z0-9][a-zA-Z0-9._-]{0,62}$'),
  expires_at timestamptz not null,
  created_at timestamptz not null default now(),
  state text not null default 'offered' check (state in ('offered','queued','generating','audio_ready','stopped','cancelled')),
  audio_path text,
  failure_reason text,
  check (state <> 'audio_ready' or audio_path is not null)
);
alter table public.radin_narration_requests enable row level security;
revoke all on public.radin_narration_requests from public, anon, authenticated;
grant select,insert,update on public.radin_narration_requests to service_role;
create index radin_narration_queued_idx on public.radin_narration_requests (created_at,id) where state='queued';
create index radin_narration_actor_job_idx on public.radin_narration_requests (actor,job_id,created_at desc);
-- Two concurrently displayed quotes for the same source cannot buy two jobs.
-- A stopped request retains the lock: resolve provider/billing uncertainty first.
create unique index radin_one_narration_per_revision_idx
  on public.radin_narration_requests (actor,job_id,source_revision,style_revision,source_hash)
  where state in ('queued','generating','audio_ready','stopped');
