-- Applied production migration 20261129090712: infographic_caption_long_source_links
-- Historical schema record; do not replay automatically on production.
alter table public.telegram_infographic_publications drop constraint telegram_infographic_publications_caption_check; alter table public.telegram_infographic_publications add constraint telegram_infographic_publications_caption_check check (length(caption) between 1 and 16384);;

