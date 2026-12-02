-- Applied production migration 20261201215715: media_watermark_jobs
-- Historical schema record; do not replay automatically on production.
CREATE TABLE IF NOT EXISTS public.media_watermark_jobs (
 source_hash text PRIMARY KEY CHECK(source_hash ~ '^[a-f0-9]{64}$'),
 item_id uuid NOT NULL REFERENCES public.news_items(id) ON DELETE CASCADE,
 kind text NOT NULL CHECK(kind IN ('image','video')),
 state text NOT NULL CHECK(state IN ('processing','ready','failed','unknown')),
 result jsonb, error_code text,
 created_at timestamptz NOT NULL DEFAULT now(),updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.media_watermark_jobs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.media_watermark_jobs FROM PUBLIC,anon,authenticated;
GRANT SELECT,INSERT,UPDATE,DELETE ON public.media_watermark_jobs TO service_role;
CREATE INDEX IF NOT EXISTS media_watermark_jobs_item_idx ON public.media_watermark_jobs(item_id);
;

