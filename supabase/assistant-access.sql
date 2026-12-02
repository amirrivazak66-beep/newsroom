-- Dedicated staff role: backend only; never expose staff grants to the public API.
create table if not exists public.telegram_assistants (
 telegram_user_id bigint primary key check (telegram_user_id > 0 and telegram_user_id <= 9007199254740991),
 active boolean not null default true,
 created_by bigint not null,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 revoked_by bigint
);
alter table public.telegram_assistants enable row level security;
revoke all on table public.telegram_assistants from public, anon, authenticated;
grant select,insert,update on table public.telegram_assistants to service_role;
comment on table public.telegram_assistants is 'Telegram editorial assistants; only signed webhook owner flow can manage. No client access.';
create policy telegram_assistants_backend_only on public.telegram_assistants for all to service_role using (true) with check (true);
