-- Applied production migration 20261201220625: media_watermark_service_policy
-- Historical schema record; do not replay automatically on production.
CREATE POLICY media_watermark_service_only ON public.media_watermark_jobs FOR ALL TO service_role USING (true) WITH CHECK (true);;

