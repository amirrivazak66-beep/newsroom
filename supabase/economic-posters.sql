alter table public.news_items add column poster_style text not null default 'economic' check(poster_style in('economic','creative'));
comment on column public.news_items.poster_style is 'Economic is the default: source photograph plus Gemini headline, no paid image/QA fallback. Creative requires explicit user choice.';
