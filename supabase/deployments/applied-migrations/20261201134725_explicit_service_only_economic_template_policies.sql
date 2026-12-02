-- Applied production migration 20261201134725: explicit_service_only_economic_template_policies
-- Historical schema record; do not replay automatically on production.
create policy economic_template_service_only on public.economic_poster_template for all to service_role using(true) with check(true); create policy economic_draft_service_only on public.economic_template_drafts for all to service_role using(true) with check(true);;

