alter table public.news_items
  add column if not exists economic_image_layout text not null default 'standard'
  check (economic_image_layout in ('standard','text_table'));

create or replace function public.choose_radin_text_table(
  p_item_id uuid,p_actor bigint,p_token text,p_revision integer,p_layout text
) returns boolean language plpgsql set search_path to '' as $$
declare n public.news_items%rowtype;
begin
  if p_actor is null or p_layout is null or p_layout not in ('standard','text_table')
     or (p_token is null)=(p_revision is null) then return false; end if;
  select * into n from public.news_items
  where id=p_item_id and telegram_chat_id=p_actor and not published
    and publication_state='idle' and scheduled_at is null and review_status<>'rejected'
    and video_file_id is null and instagram_import_id is null
    and coalesce(nullif(original_image_url,''),nullif(image_url,'')) is not null
  for update;
  if not found then return false; end if;
  if p_token is not null then
    if p_layout <> 'text_table' or p_token !~ '^[a-f0-9]{12}$'
       or n.poster_style is distinct from 'pending' or n.poster_choice_token is distinct from p_token then return false; end if;
  elsif n.editorial_revision is distinct from p_revision or n.telegram_preview_message_id is null
        or n.graphic_image_url is null
        or (n.poster_style='economic' and n.economic_image_layout=p_layout) then
    return false;
  end if;
  if exists (select 1 from public.radin_preview_jobs
             where item_id=p_item_id and state in ('queued','processing')) then return false; end if;
  update public.news_items set poster_style='economic',economic_image_layout=p_layout,
    telegram_generate_graphic=true,pending_graphic_prompt=null,graphic_image_url=null,
    graphic_quality_status=null,graphic_quality_score=null,graphic_quality_notes=null,updated_at=now()
    where id=p_item_id;
  if public.enqueue_radin_preview(p_item_id,p_actor) is distinct from true then raise exception 'poster_enqueue_failed'; end if;
  insert into public.bot_activity(item_id,event_type,actor,details)
    values(p_item_id,'economic_image_layout_selected','telegram:'||p_actor,jsonb_build_object('layout',p_layout));
  return true;
end;
$$;
revoke all on function public.choose_radin_text_table(uuid,bigint,text,integer,text) from public, anon, authenticated;
grant execute on function public.choose_radin_text_table(uuid,bigint,text,integer,text) to service_role;
