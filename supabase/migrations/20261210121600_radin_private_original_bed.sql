-- Draft: the original music bed is private, not a Telegram or public attachment.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('radin-studio-original-beds','radin-studio-original-beds',false,12582912,array['audio/wav'])
on conflict(id) do nothing;
