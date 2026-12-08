create or replace function public.normalize_imported_editorial_copy(
  p_title text, p_body text, p_keep_title boolean default false, p_keep_body boolean default false
) returns table(clean_title text, clean_body text)
language plpgsql immutable security invoker set search_path to ''
as $rule$
declare
  visible_ignorable text := chr(8203)||chr(8204)||chr(8205)||chr(65279);
  previous_key text := '';
  key_title text; key_line text; key_first text; line text; first_line text;
  rebuilt text := ''; rest text; sentence text; sentence_rest text;
  eol int; pending_blank boolean := false;
begin
  clean_title := btrim(coalesce(p_title,''));
  clean_body := btrim(coalesce(p_body,''));
  if clean_body='' then return next; return; end if;
  if not p_keep_body then
    foreach line in array regexp_split_to_array(replace(clean_body,chr(13),''),chr(10)) loop
      -- Comparison folds half-spaces and invisible layout characters only. Keep the written facts intact.
      key_line := btrim(regexp_replace(translate(line,visible_ignorable,''),'[[:space:]]+',' ','g'));
      if key_line='' then pending_blank := rebuilt<>''; continue; end if;
      if length(key_line)>=24 and key_line=previous_key then continue; end if;
      if rebuilt<>'' then rebuilt:=rebuilt||case when pending_blank then E'\n\n' else E'\n' end; end if;
      rebuilt:=rebuilt||btrim(line);
      previous_key:=key_line; pending_blank:=false;
    end loop;
    if rebuilt<>'' then clean_body:=rebuilt; end if;
  end if;
  if p_keep_title or p_keep_body or clean_title='' then return next; return; end if;
  eol:=strpos(clean_body,chr(10));
  first_line:=case when eol>0 then left(clean_body,eol-1) else clean_body end;
  rest:=case when eol>0 then ltrim(substr(clean_body,eol+1),E' \t\n\r') else '' end;
  key_title:=btrim(regexp_replace(translate(clean_title,visible_ignorable,''),'[[:space:]]+',' ','g'));
  key_first:=btrim(regexp_replace(translate(first_line,visible_ignorable,''),'[[:space:]]+',' ','g'));
  if length(key_title)>=12 and key_title=key_first and rest~'[[:alnum:]]' then
    clean_body:=rest;
  elsif length(key_title)>=32 and length(key_first)>length(key_title)
      and left(key_first,length(key_title))=key_title then
    -- A caption-derived headline was cut off. Promote an actual complete opening
    -- sentence, only if recognizable and if substantive body text remains.
    sentence:=substring(first_line from '^(.{18,150}?[.!؟?])(?:[[:space:]]|$)');
    if sentence is not null then
      sentence_rest:=ltrim(substr(clean_body,length(sentence)+1),E' \t\n\r');
      if sentence_rest~'[[:alnum:]]' then
        clean_title:=rtrim(sentence,'.');
        clean_body:=sentence_rest;
      end if;
    end if;
  end if;
  return next;
end;
$rule$;
revoke all on function public.normalize_imported_editorial_copy(text,text,boolean,boolean) from public, anon, authenticated;
grant execute on function public.normalize_imported_editorial_copy(text,text,boolean,boolean) to service_role;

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
 if n.source_type='instagram' then
  select jsonb_set(jsonb_set(p,'{title}',to_jsonb(c.clean_title)),'{body}',to_jsonb(c.clean_body)) into p
  from public.normalize_imported_editorial_copy(p->>'title',p->>'body',coalesce(n.telegram_headline_edited,false),coalesce(n.telegram_caption_edited,false)) c;
 end if;
 if n.instagram_media is not null then p:=p||jsonb_build_object('instagram_media',n.instagram_media,'instagram_mode',n.instagram_mode);end if;
 h:=encode(sha256(convert_to(p::text,'UTF8')),'hex');
 insert into public.editorial_versions(item_id,revision,payload,payload_hash) values(n.id,n.editorial_revision,p,h);
 update public.news_items set final_payload=p,final_payload_hash=h where id=n.id;
 return jsonb_build_object('revision',n.editorial_revision,'payload',p,'trace_id',n.trace_id);
end;$function$;
