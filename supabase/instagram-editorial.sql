CREATE OR REPLACE FUNCTION public.seal_editorial_version(p_item_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare n public.news_items%rowtype;p jsonb;h text;body_text text;
begin
 select * into n from public.news_items where id=p_item_id for update;
 if not found then return null;end if;
 if n.final_payload is not null then return jsonb_build_object('revision',n.editorial_revision,'payload',n.final_payload,'trace_id',n.trace_id);end if;
 body_text:=case when n.telegram_caption_edited or n.telegram_translation_language is not null then coalesce(nullif(n.rewritten_text,''),nullif(n.original_summary,''),nullif(n.summary,''),n.title,'') else coalesce(nullif(n.original_summary,''),nullif(n.summary,''),nullif(n.rewritten_text,''),n.title,'') end;
 if n.source_type='telegram' then body_text:=trim(regexp_replace(regexp_replace(body_text,'https?://[^[:space:]<>]+|(?:www\.)?t\.me/[^[:space:]<>]+|telegram\.me/[^[:space:]<>]+','','gi'),'(^|[[:space:]])@[a-z0-9_]+',' ','gi'));end if;
 p:=jsonb_build_object('title',coalesce(nullif(n.rewritten_title,''),n.title),'body',body_text,'category',n.category,'source_name',n.source_name,'source_type',n.source_type,'pub_date',n.pub_date,'graphic_url',coalesce(n.graphic_image_url,''),'original_image_url',coalesce(n.original_image_url,''),'video_file_id',n.video_file_id);
 if n.instagram_media is not null then p:=p||jsonb_build_object('instagram_media',n.instagram_media,'instagram_mode',n.instagram_mode);end if;
 h:=encode(sha256(convert_to(p::text,'UTF8')),'hex');
 insert into public.editorial_versions(item_id,revision,payload,payload_hash) values(n.id,n.editorial_revision,p,h);
 update public.news_items set final_payload=p,final_payload_hash=h where id=n.id;
 return jsonb_build_object('revision',n.editorial_revision,'payload',p,'trace_id',n.trace_id);
end;$function$
;

