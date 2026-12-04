create table public.infographic_albums(id uuid primary key default gen_random_uuid(),actor_id bigint not null,group_key text not null,item_id uuid references public.news_items(id),updated_at timestamptz not null default now(),unique(actor_id,group_key));
create table public.infographic_album_slides(album_id uuid references public.infographic_albums(id),message_id bigint,file_id text,kind text not null,caption text not null default '',primary key(album_id,message_id));
create table public.infographic_studio_jobs(id uuid primary key default gen_random_uuid(),actor_id bigint not null,item_id uuid not null references public.news_items(id),source_id uuid not null,source_kind text not null,input_snapshot jsonb not null,fingerprint text not null,state text not null default 'draft',extraction jsonb,research jsonb,output_url text,output_caption text,error_code text,edit_message_id bigint,edit_until timestamptz,created_at timestamptz not null default now(),updated_at timestamptz not null default now(),unique(actor_id,source_id,source_kind,fingerprint),check(state in('draft','reading','review','researching','researched','designing','ready','failed','unknown')));
create table public.infographic_studio_tickets(id uuid primary key default gen_random_uuid(),job_id uuid not null references public.infographic_studio_jobs(id),actor_id bigint not null,operation text not null check(operation in('read','web','design')),cap_usd numeric not null,stamp timestamptz not null,consumed boolean not null default false,expires_at timestamptz not null default now()+interval '15 minutes');
do $$declare t text;begin foreach t in array array['infographic_albums','infographic_album_slides','infographic_studio_jobs','infographic_studio_tickets'] loop execute format('alter table public.%I enable row level security',t);execute format('revoke all on public.%I from public,anon,authenticated',t);execute format('grant select,insert,update on public.%I to service_role',t);execute format('create policy studio_service_only on public.%I for all to service_role using(true) with check(true)',t);end loop;end$$;
create function public.collect_infographic_slide(p_actor bigint,p_owner boolean,p_group text,p_message bigint,p_file text,p_kind text,p_caption text) returns jsonb language plpgsql security invoker set search_path='' as $$
declare a public.infographic_albums%rowtype;c integer;added integer;
begin
 if p_actor<=0 or p_actor is null or not coalesce(p_owner,false) and not exists(select 1 from public.telegram_assistants where telegram_user_id=p_actor and active) then return jsonb_build_object('error','access_denied');end if;
 if p_group!~'^[A-Za-z0-9_-]{1,100}$' or p_message<=0 or p_kind not in('photo','unsupported') or length(coalesce(p_file,''))>512 then return jsonb_build_object('error','invalid_slide');end if;
 insert into public.infographic_albums(actor_id,group_key) values(p_actor,p_group) on conflict(actor_id,group_key) do nothing;
 select * into a from public.infographic_albums where actor_id=p_actor and group_key=p_group for update;
 select count(*) into c from public.infographic_album_slides where album_id=a.id;
 if c<=10 then insert into public.infographic_album_slides(album_id,message_id,file_id,kind,caption) values(a.id,p_message,p_file,p_kind,left(coalesce(p_caption,''),4000)) on conflict(album_id,message_id) do update set file_id=excluded.file_id,kind=excluded.kind,caption=excluded.caption where (infographic_album_slides.file_id,infographic_album_slides.kind,infographic_album_slides.caption) is distinct from (excluded.file_id,excluded.kind,excluded.caption);get diagnostics added=row_count;end if;
 if added=1 then update public.infographic_albums set updated_at=now() where id=a.id;end if;
 return jsonb_build_object('id',a.id,'first',c=0 and added=1,'overflow',(select count(*)>10 from public.infographic_album_slides where album_id=a.id) and coalesce(added,0)=1);
end;$$;
create function public.infographic_studio_source(p_actor bigint,p_id uuid,p_kind text) returns jsonb language plpgsql stable security invoker set search_path='' as $$
declare a public.infographic_albums%rowtype;n public.news_items%rowtype;v jsonb;c integer;
begin
 if p_kind='album' then
  select * into a from public.infographic_albums where id=p_id and actor_id=p_actor;if not found then return null;end if;
  if a.updated_at>now()-interval '4 seconds' then raise exception 'album_receiving';end if;
  select count(*) into c from public.infographic_album_slides where album_id=a.id;
  if c>10 then raise exception 'album_over_10';end if;
  if c<1 or exists(select 1 from public.infographic_album_slides where album_id=a.id and kind<>'photo') then raise exception 'album_images_only';end if;
  select jsonb_build_object('slides',jsonb_agg(jsonb_build_object('file_id',file_id,'message_id',message_id,'caption',caption) order by message_id),'caption',string_agg(caption,E'\n' order by message_id)) into v from public.infographic_album_slides where album_id=a.id;return v;
 elsif p_kind='item' then
  select * into n from public.news_items where id=p_id and telegram_chat_id=p_actor and review_status<>'rejected';if not found then return null;end if;
  return jsonb_build_object('slides',case when coalesce(n.original_image_url,n.image_url,'')<>'' then jsonb_build_array(jsonb_build_object('url',coalesce(n.original_image_url,n.image_url))) else '[]'::jsonb end,'caption',left(coalesce(n.original_summary,n.summary,n.rewritten_text,''),4000),'title',coalesce(n.original_title,n.title,''),'revision',n.editorial_revision,'source_name',n.source_name,'source_url',n.source_url);
 end if;return null;
end;$$;
create function public.infographic_studio_action(p_actor bigint,p_owner boolean,p_action text,p_id uuid default null,p_kind text default null,p_edit jsonb default null) returns jsonb language plpgsql security invoker set search_path='' as $$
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
revoke all on function public.collect_infographic_slide(bigint,boolean,text,bigint,text,text,text),public.infographic_studio_source(bigint,uuid,text),public.infographic_studio_action(bigint,boolean,text,uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.collect_infographic_slide(bigint,boolean,text,bigint,text,text,text),public.infographic_studio_source(bigint,uuid,text),public.infographic_studio_action(bigint,boolean,text,uuid,text,jsonb) to service_role;
insert into public.ai_cost_rates(task,label,unit_usd) values('infographic_banner_read','خواندن بنر و اسلایدهای اینفوگرافیک',null),('infographic_studio_web','تحقیق وب اختیاری اینفوگرافیک',null) on conflict(task) do nothing;

create index infographic_album_actor_time on public.infographic_albums(actor_id,updated_at desc);
create index infographic_studio_actor_time on public.infographic_studio_jobs(actor_id,updated_at desc);
