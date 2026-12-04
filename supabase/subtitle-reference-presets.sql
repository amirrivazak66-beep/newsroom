CREATE OR REPLACE FUNCTION public.set_subtitle_draft(p_actor bigint, p_job uuid, p_revision integer, p_style jsonb, p_edits jsonb, p_preview boolean DEFAULT false, p_owner boolean DEFAULT false)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare j public.video_persian_jobs%rowtype;n public.news_items%rowtype;v integer;
begin
 if not p_owner and not exists(select 1 from public.telegram_assistants where telegram_user_id=p_actor and active) then return jsonb_build_object('error','access_denied');end if;
 if p_style is null or jsonb_typeof(p_style)<>'object' or (p_style-'color'-'background'-'opacity'-'size'-'font'-'position'-'theme'-'motion')<>'{}'::jsonb or not(p_style ?& array['color','background','opacity','size','font','position']) or coalesce(p_style->>'color','')!~'^#[0-9A-Fa-f]{6}$' or coalesce(p_style->>'background','')!~'^#[0-9A-Fa-f]{6}$' or coalesce(p_style->>'opacity','') not in('0','35','65','85','100') or coalesce(p_style->>'size','') not in('24','32','40','56','64','80') or coalesce(p_style->>'font','') not in('bold','regular') or coalesce(p_style->>'position','') not in('bottom','middle') or p_style ? 'theme' and coalesce(p_style->>'theme','') not in('plain','gold','red','blue','light') or p_style ? 'motion' and coalesce(p_style->>'motion','') not in('none','fade') then return jsonb_build_object('error','invalid_style');end if;
 if p_job is null then
  if not p_owner or p_edits<>'{}'::jsonb or p_preview then return jsonb_build_object('error','owner_only');end if;
  update public.subtitle_style_defaults set style=p_style,revision=revision+1 where id and revision=p_revision returning revision into v;
  return case when found then jsonb_build_object('ok',true,'revision',v) else jsonb_build_object('error','stale') end;
 end if;
 select * into j from public.video_persian_jobs where id=p_job and actor_id=p_actor for update;
 if not found or j.state not in('confirm','review') or j.style_revision<>p_revision then return jsonb_build_object('error','stale_or_locked');end if;
 select * into n from public.news_items where id=j.item_id for update;
 if not found or n.telegram_chat_id<>p_actor or n.published or n.review_status='rejected' or n.publication_state in('claimed','sending','sent','unknown') or n.editorial_revision<>j.source_revision or not public.video_persian_source_matches(j,n) then return jsonb_build_object('error','item_locked');end if;
 if p_edits is null or jsonb_typeof(p_edits)<>'object' or (p_edits-'lines'-'segments')<>'{}'::jsonb or octet_length(p_edits::text)>100000 then return jsonb_build_object('error','invalid_edits');end if;
 if p_edits<>'{}'::jsonb and (j.translation is null or jsonb_typeof(p_edits->'lines') is distinct from 'array' or jsonb_typeof(p_edits->'segments') is distinct from 'array' or jsonb_array_length(p_edits->'lines')<>jsonb_array_length(j.transcript->'segments') or jsonb_array_length(p_edits->'segments')<>jsonb_array_length(j.transcript->'segments')) then return jsonb_build_object('error','invalid_edits');end if;
 if p_preview and (j.state<>'review' or not(j.transcript ? 'segments') or not(j.translation ? 'lines_fa')) then return jsonb_build_object('error','preview_unavailable');end if;
 if p_preview and (select count(*) from public.subtitle_preview_requests where actor_id=p_actor and created_at>=now()-interval '24 hours')>=10 then return jsonb_build_object('error','preview_limit');end if;
 v:=j.style_revision+case when j.subtitle_style is distinct from p_style or j.subtitle_edits is distinct from p_edits then 1 else 0 end;
 if p_preview and v=j.rendered_style_revision then return jsonb_build_object('ok',true,'cached',true,'revision',v);end if;
 if p_preview then insert into public.subtitle_preview_requests(actor_id,job_id) values(p_actor,p_job);end if;
 update public.video_persian_jobs set subtitle_style=p_style,subtitle_edits=p_edits,style_revision=v,state=case when p_preview then 'translated' else state end,output_path=case when p_preview then null else output_path end,output_file_id=case when p_preview then null else output_file_id end,error_code=null,updated_at=now() where id=j.id;
 return jsonb_build_object('ok',true,'revision',v);
end;$function$
;
REVOKE ALL ON FUNCTION public.set_subtitle_draft(bigint,uuid,integer,jsonb,jsonb,boolean,boolean) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.set_subtitle_draft(bigint,uuid,integer,jsonb,jsonb,boolean,boolean) TO service_role;

