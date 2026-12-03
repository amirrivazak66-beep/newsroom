-- Each render invocation processes at most six cues, avoiding the Edge wall-clock deadline.
-- This adds receipts only; no stopped job is automatically resumed.
alter table public.video_persian_jobs add column render_progress jsonb not null default '{}';
