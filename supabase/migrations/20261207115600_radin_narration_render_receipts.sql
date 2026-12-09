-- Draft only. Apply together with the private narration store and a verified render host.
begin;
alter table public.radin_narration_requests drop constraint radin_narration_requests_state_check;
alter table public.radin_narration_requests add constraint radin_narration_requests_state_check
  check (state in ('offered','queued','generating','audio_ready','stopped','cancelled',
    'rendering','render_failed','dub_ready','sending','send_unknown','delivered'));
alter table public.radin_narration_requests
  add column dub_output jsonb,
  add column private_message_id bigint,
  add column telegram_file_id text,
  add constraint radin_dub_audio_checkpoint check (
    state not in ('rendering','render_failed','dub_ready','sending','send_unknown','delivered')
    or audio_path is not null),
  add constraint radin_dub_render_checkpoint check (
    state not in ('dub_ready','sending','send_unknown','delivered') or dub_output is not null),
  add constraint radin_dub_delivery_checkpoint check (
    state <> 'delivered' or (private_message_id is not null and private_message_id > 0 and telegram_file_id is not null));
drop index public.radin_one_narration_per_revision_idx;
create unique index radin_one_narration_per_revision_idx
  on public.radin_narration_requests(actor,job_id,source_revision,style_revision,source_hash)
  where state in ('queued','generating','audio_ready','stopped','rendering','render_failed',
    'dub_ready','sending','send_unknown','delivered');
commit;
