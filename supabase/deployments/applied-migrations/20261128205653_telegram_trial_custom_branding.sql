-- Applied production migration 20261128205653: telegram_trial_custom_branding
-- Historical schema record; do not replay automatically on production.
create table public.telegram_brand_profiles (
 telegram_user_id bigint primary key references public.telegram_trial_accounts(telegram_user_id),
 chat_id bigint not null check(chat_id=telegram_user_id),
 step text not null default 'logo' check(step in ('logo','color','channel','ready')),
 logo_path text,
 primary_color text check(primary_color ~ '^#[A-Fa-f0-9]{6}$'),
 channel_tag text check(channel_tag ~ '^@[A-Za-z][A-Za-z0-9_]{4,31}$'),
 updated_at timestamptz not null default now(),
 check(step<>'ready' or (logo_path is not null and primary_color is not null and channel_tag is not null))
);
alter table public.telegram_brand_profiles enable row level security;
revoke all on public.telegram_brand_profiles from public,anon,authenticated;
grant select,insert,update on public.telegram_brand_profiles to service_role;
create policy brand_profiles_backend_only on public.telegram_brand_profiles for all to service_role using(true) with check(true);
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types) values('telegram-brand-assets','telegram-brand-assets',false,1048576,array['image/png','image/jpeg','image/webp']) on conflict(id) do nothing;
;

