-- Applied migration; historical record, not an instruction to replay on production.
alter table public.video_persian_jobs add column translation_attempts integer not null default 0 check(translation_attempts between 0 and 1);
insert into public.ai_cost_rates(task,label,unit_usd) values('subtitle_transcription','رونویسی و زمان‌بندی ویدیو',null),('video_persian_translation','ترجمهٔ فارسی ویدیو و کپشن',null) on conflict(task) do nothing;
;

