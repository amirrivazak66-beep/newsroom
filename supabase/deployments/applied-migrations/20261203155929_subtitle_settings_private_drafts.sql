-- Subtitle drafts are service-only; signed Telegram actor and current staff membership are checked by the bot.
create table public.subtitle_style_defaults(id boolean primary key default true check(id),style jsonb not null default '{"color":"#FFFFFF","background":"#000000","opacity":65,"size":32,"font":"bold","position":"bottom"}',revision integer not null default 0);
insert into public.subtitle_style_defaults(id) values(true);
create table public.subtitle_edit_prompts(actor_id bigint primary key,chat_id bigint not null,prompt_id bigint not null,job_id uuid references public.video_persian_jobs(id),revision integer not null,kind text not null check(kind in('color','background','line','time')),expires_at timestamptz not null default now()+interval '10 minutes');
alter table public.subtitle_style_defaults enable row level security;
alter table public.subtitle_edit_prompts enable row level security;
revoke all on public.subtitle_style_defaults,public.subtitle_edit_prompts from public,anon,authenticated;
grant select,insert,update,delete on public.subtitle_style_defaults,public.subtitle_edit_prompts to service_role;
create policy "Subtitle defaults service only" on public.subtitle_style_defaults for all to service_role using(true) with check(true);
create policy "Subtitle prompts service only" on public.subtitle_edit_prompts for all to service_role using(true) with check(true);
alter table public.video_persian_jobs add column subtitle_style jsonb,add column subtitle_edits jsonb not null default '{}',add column style_revision integer not null default 0 check(style_revision between 0 and 10000),add column rendered_style_revision integer not null default 0;
create function public.subtitle_style_guard() returns trigger language plpgsql security invoker set search_path='' as $$
begin
 if TG_OP='INSERT' and new.subtitle_style is null then select style into new.subtitle_style from public.subtitle_style_defaults where id;end if;
 if new.state='applied' and new.style_revision<>new.rendered_style_revision then raise exception 'subtitle_preview_required';end if;
 return new;
end;$$;
create trigger subtitle_style_snapshot before insert or update on public.video_persian_jobs for each row execute function public.subtitle_style_guard();
create function public.set_subtitle_draft(p_actor bigint,p_job uuid,p_revision integer,p_style jsonb,p_edits jsonb,p_preview boolean default false,p_owner boolean default false) returns jsonb language plpgsql security invoker set search_path='' as $$
declare j public.video_persian_jobs%rowtype;n public.news_items%rowtype;v integer;
begin
 if not p_owner and not exists(select 1 from public.telegram_assistants where telegram_user_id=p_actor and active) then return jsonb_build_object('error','access_denied');end if;
 if p_style is null or jsonb_typeof(p_style)<>'object' or (p_style-'color'-'background'-'opacity'-'size'-'font'-'position')<>'{}'::jsonb or not(p_style ?& array['color','background','opacity','size','font','position']) or coalesce(p_style->>'color','')!~'^#[0-9A-Fa-f]{6}$' or coalesce(p_style->>'background','')!~'^#[0-9A-Fa-f]{6}$' or coalesce(p_style->>'opacity','') not in('0','35','65','85') or coalesce(p_style->>'size','') not in('24','32','40') or coalesce(p_style->>'font','') not in('bold','regular') or coalesce(p_style->>'position','') not in('bottom','middle') then return jsonb_build_object('error','invalid_style');end if;
 if p_job is null then
  if not p_owner or p_edits<>'{}'::jsonb or p_preview then return jsonb_build_object('error','owner_only');end if;
  update public.subtitle_style_defaults set style=p_style,revision=revision+1 where id and revision=p_revision returning revision into v;
  return case when found then jsonb_build_object('ok',true,'revision',v) else jsonb_build_object('error','stale') end;
 end if;
 select * into j from public.video_persian_jobs where id=p_job and actor_id=p_actor for update;
 if not found or j.state not in('confirm','review') or j.style_revision<>p_revision then return jsonb_build_object('error','stale_or_locked');end if;
 select * into n from public.news_items where id=j.item_id for update;
 if not found or n.telegram_chat_id<>p_actor or n.published or n.review_status='rejected' or n.publication_state in('claimed','sending','sent','unknown') or n.editorial_revision<>j.source_revision or n.instagram_media->j.media_index->>'file_id' is distinct from j.source_file_id then return jsonb_build_object('error','item_locked');end if;
 if p_edits is null or jsonb_typeof(p_edits)<>'object' or (p_edits-'lines'-'segments')<>'{}'::jsonb or octet_length(p_edits::text)>100000 then return jsonb_build_object('error','invalid_edits');end if;
 if p_edits<>'{}'::jsonb and (j.translation is null or jsonb_typeof(p_edits->'lines') is distinct from 'array' or jsonb_typeof(p_edits->'segments') is distinct from 'array' or jsonb_array_length(p_edits->'lines')<>jsonb_array_length(j.transcript->'segments') or jsonb_array_length(p_edits->'segments')<>jsonb_array_length(j.transcript->'segments')) then return jsonb_build_object('error','invalid_edits');end if;
 if p_preview and (j.state<>'review' or not(j.transcript ? 'segments') or not(j.translation ? 'lines_fa')) then return jsonb_build_object('error','preview_unavailable');end if;
 if p_preview and (select count(*) from public.subtitle_preview_requests where actor_id=p_actor and created_at>=now()-interval '24 hours')>=10 then return jsonb_build_object('error','preview_limit');end if;
 v:=j.style_revision+case when j.subtitle_style is distinct from p_style or j.subtitle_edits is distinct from p_edits then 1 else 0 end;
 if p_preview and v=j.rendered_style_revision then return jsonb_build_object('ok',true,'cached',true,'revision',v);end if;
 if p_preview then insert into public.subtitle_preview_requests(actor_id,job_id) values(p_actor,p_job);end if;
 update public.video_persian_jobs set subtitle_style=p_style,subtitle_edits=p_edits,style_revision=v,state=case when p_preview then 'translated' else state end,output_path=case when p_preview then null else output_path end,output_file_id=case when p_preview then null else output_file_id end,error_code=null,updated_at=now() where id=j.id;
 return jsonb_build_object('ok',true,'revision',v);
end;$$;
create table public.subtitle_preview_requests(id bigint generated always as identity primary key,actor_id bigint not null,job_id uuid not null references public.video_persian_jobs(id),created_at timestamptz not null default now());
create index subtitle_preview_actor_time on public.subtitle_preview_requests(actor_id,created_at);
alter table public.subtitle_preview_requests enable row level security;
revoke all on public.subtitle_preview_requests from public,anon,authenticated;
grant select,insert on public.subtitle_preview_requests to service_role;
grant usage,select on sequence public.subtitle_preview_requests_id_seq to service_role;
create policy "Subtitle preview service only" on public.subtitle_preview_requests for all to service_role using(true) with check(true);
revoke all on function public.subtitle_style_guard(),public.set_subtitle_draft(bigint,uuid,integer,jsonb,jsonb,boolean,boolean) from public,anon,authenticated;
grant execute on function public.subtitle_style_guard(),public.set_subtitle_draft(bigint,uuid,integer,jsonb,jsonb,boolean,boolean) to service_role;
