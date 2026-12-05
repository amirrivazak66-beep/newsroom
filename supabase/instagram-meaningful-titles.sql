-- Meaningful titles tolerate punctuation and invisible introductory lines.
create or replace function public.instagram_caption_title(p_text text) returns text
language sql immutable set search_path='' as $$
 select left(trim(line),160) from regexp_split_to_table(
 translate(coalesce(p_text,''), chr(8204)||chr(8205)||chr(8206)||chr(8207)||chr(8294)||chr(8295)||chr(8296)||chr(8297),''), E'\\r?\\n')
 with ordinality as lines(line,n)
 where length(regexp_replace(line,'[^A-Za-z0-9آ-ی]','','g'))>=3 order by n limit 1
$$;
revoke all on function public.instagram_caption_title(text) from public,anon,authenticated;
grant execute on function public.instagram_caption_title(text) to service_role;
create or replace function public.materialize_instagram_import(p_job uuid,p_title text,p_body text,p_image text) returns uuid language plpgsql security invoker set search_path='' as $$
declare j public.instagram_import_jobs%rowtype;item uuid;
begin
 select * into j from public.instagram_import_jobs where id=p_job for update;
 if j.item_id is not null then return j.item_id;end if;
 p_title:=coalesce(public.instagram_caption_title(p_title),public.instagram_caption_title(p_body));
 if not found or j.state<>'ready' or j.media is null or coalesce(length(trim(p_title)),0)<3 or coalesce(length(trim(p_body)),0)<12 or p_image!~'^https://' then raise exception 'instagram_import_not_ready';end if;
 insert into public.news_items(title,original_title,summary,original_summary,image_url,source_url,source_type,source_name,pub_date,published,review_status,telegram_chat_id,poster_style,instagram_import_id,instagram_media)
 values(left(p_title,500),left(p_title,500),left(p_body,5000),left(p_body,5000),p_image,'instagram:import/'||j.id,'instagram','@'||(j.post->>'username'),coalesce((j.post->>'published_at')::timestamptz,j.created_at),false,'pending',j.actor_id,'pending',j.id,j.media) returning id into item;
 update public.instagram_import_jobs set item_id=item,state='complete',error_code=null,updated_at=now() where id=j.id;
 insert into public.bot_activity(event_type,item_id,actor,details) values('instagram_imported',item,'telegram:'||j.actor_id,jsonb_build_object('shortcode',j.shortcode,'media_count',jsonb_array_length(j.media),'provider_cost_usd',j.provider_cost_usd));return item;
end;$$;
