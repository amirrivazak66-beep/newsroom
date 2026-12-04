create or replace function public.infographic_studio_action(p_actor bigint,p_owner boolean,p_action text,p_id uuid default null,p_kind text default null,p_edit jsonb default null) returns jsonb language plpgsql security invoker set search_path='' as $$
declare j public.infographic_studio_jobs%rowtype;t public.infographic_studio_tickets%rowtype;a public.infographic_albums%rowtype;s jsonb;nid uuid;cap numeric;
begin
 if p_actor<=0 or p_actor is null or not coalesce(p_owner,false) and not exists(select 1 from public.telegram_assistants where telegram_user_id=p_actor and active) then return jsonb_build_object('error','access_denied');end if;
 if p_action='list' then return jsonb_build_object('albums',coalesce((select jsonb_agg(to_jsonb(x)) from(select id,updated_at from public.infographic_albums where actor_id=p_actor order by updated_at desc limit 10)x),'[]'::jsonb),'jobs',coalesce((select jsonb_agg(to_jsonb(x)) from(select id,state from public.infographic_studio_jobs where actor_id=p_actor order by updated_at desc limit 10)x),'[]'::jsonb));end if;
 if p_action='open' then
  s:=public.infographic_studio_source(p_actor,p_id,p_kind);if s is null then return jsonb_build_object('error','source_unavailable');end if;
  if p_kind='album' then
   select * into a from public.infographic_albums where id=p_id and actor_id=p_actor for update;
   nid:=a.item_id;
   if nid is null then insert into public.news_items(title,original_title,original_summary,summary,telegram_chat_id,source_type,source_name,source_url,published,review_status,poster_style)
    values(left(coalesce(nullif(s->>'caption',''),'آلبوم ارسالی تلگرام'),160),left(coalesce(nullif(s->>'caption',''),'آلبوم ارسالی تلگرام'),160),s->>'caption',s->>'caption',p_actor,'telegram','آلبوم ارسالی','telegram:album/'||p_actor||'/'||a.group_key,false,'pending','pending') returning id into nid;update public.infographic_albums set item_id=nid where id=a.id;end if;
  else nid:=p_id;end if;
  insert into public.infographic_studio_jobs(actor_id,item_id,source_id,source_kind,input_snapshot,fingerprint) values(p_actor,nid,p_id,p_kind,s,md5(s::text)) on conflict do nothing;
  select * into j from public.infographic_studio_jobs where actor_id=p_actor and source_id=p_id and source_kind=p_kind and fingerprint=md5(s::text);return jsonb_build_object('job',to_jsonb(j));
 end if;
 if p_action='run' then
  select * into t from public.infographic_studio_tickets where id=p_id and actor_id=p_actor for update;if not found then return jsonb_build_object('error','ticket_unavailable');end if;
  select * into j from public.infographic_studio_jobs where id=t.job_id and actor_id=p_actor for update;
  if t.consumed then if public.infographic_studio_source(p_actor,j.source_id,j.source_kind) is distinct from j.input_snapshot then return jsonb_build_object('error','source_changed');end if;return jsonb_build_object('job',to_jsonb(j),'reused',true);end if;
  if t.expires_at<now() or j.updated_at is distinct from t.stamp then return jsonb_build_object('error','quote_expired_or_changed');end if;
  p_kind:=t.operation;
 else select * into j from public.infographic_studio_jobs where id=p_id and actor_id=p_actor for update;end if;
 if j.id is null then return jsonb_build_object('error','job_unavailable');end if;
 s:=public.infographic_studio_source(p_actor,j.source_id,j.source_kind);if s is distinct from j.input_snapshot then return jsonb_build_object('error','source_changed');end if;
 if p_action='status' then return jsonb_build_object('job',to_jsonb(j));end if;
 if p_action='approve' and j.state in('review','researched') and j.extraction is not null then
  if exists(select 1 from jsonb_array_elements(j.extraction->'slides') x where (x->>'unreadable')::boolean) and not coalesce((j.extraction->>'manual')::boolean,false) then return jsonb_build_object('error','unreadable_slides');end if;
  update public.infographic_studio_jobs set extraction=jsonb_set(extraction,'{approved}','true'),updated_at=now() where id=j.id returning * into j;return jsonb_build_object('job',to_jsonb(j));
 end if;
 if p_action='edit' and j.state in('review','researched','ready') and p_edit is not null and length(p_edit::text)<30000 then
  if jsonb_typeof(p_edit->'points')<>'array' or jsonb_array_length(p_edit->'points') not between 2 and 10 then return jsonb_build_object('error','invalid_edit');end if;
  update public.infographic_studio_jobs set extraction=p_edit||jsonb_build_object('manual',true,'approved',false),research=null,output_url=null,output_caption=null,state='review',updated_at=now() where id=j.id returning * into j;return jsonb_build_object('job',to_jsonb(j));
 end if;
 if p_action not in('quote','run') or p_kind not in('read','web','design') then return jsonb_build_object('error','invalid_action');end if;
 if j.state in('reading','researching','designing','unknown') then return jsonb_build_object('error','operation_locked');end if;
 if p_kind='read' and j.extraction is not null or p_kind='web' and j.research is not null or p_kind='design' and j.output_url is not null then return jsonb_build_object('job',to_jsonb(j),'cached',true);end if;
 if p_kind<>'read' and not coalesce((j.extraction->>'approved')::boolean,false) then return jsonb_build_object('error','approve_summary_first');end if;
 if p_kind='design' and jsonb_array_length(j.extraction->'points')<2 then return jsonb_build_object('error','insufficient_facts');end if;
 cap:=case when p_kind='design' then .10 else .05 end;
 if p_action='quote' then
  insert into public.infographic_studio_tickets(job_id,actor_id,operation,cap_usd,stamp) values(j.id,p_actor,p_kind,cap,j.updated_at) returning * into t;
  return jsonb_build_object('ticket',t.id,'operation',p_kind,'cap_usd',cap,'job',to_jsonb(j));
 end if;
 if t.cap_usd<>cap then return jsonb_build_object('error','quote_changed');end if;
 update public.infographic_studio_tickets set consumed=true where id=t.id;
 update public.infographic_studio_jobs set state=case p_kind when 'read' then 'reading' when 'web' then 'researching' else 'designing' end,error_code=null,updated_at=now() where id=j.id returning * into j;
 return jsonb_build_object('job',to_jsonb(j),'operation',p_kind,'cap_usd',cap,'ticket',t.id);
end;$$;
