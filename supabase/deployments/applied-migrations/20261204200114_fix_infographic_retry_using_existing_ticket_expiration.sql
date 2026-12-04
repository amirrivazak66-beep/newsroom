-- Tickets expire exactly 15 minutes after creation; the deployed table has no created_at column.
create or replace function public.infographic_confirmed_retry(p_item uuid,p_kind text,p_provider text) returns jsonb language plpgsql security invoker set search_path='' as $$
declare consent timestamptz;
begin
 select max(t.expires_at-interval '15 minutes') into consent from public.infographic_studio_tickets t join public.infographic_studio_jobs j on j.id=t.job_id and j.actor_id=t.actor_id
 where j.item_id=p_item and t.consumed and t.expires_at>=j.updated_at and t.stamp<j.updated_at
 and ((t.operation='read' and j.state='reading' and p_kind='text' and p_provider='research') or (t.operation='web' and j.state='researching' and p_kind='text' and p_provider='research') or (t.operation='design' and j.state='designing' and p_kind='image' and p_provider='openai'));
 if consent is null then return null;end if;
 -- A fresh explicit confirmation never releases money or bypasses uncertain/active work.
 if exists(select 1 from public.ai_budget_reservations where item_id=p_item and state in('held','unknown')) then return jsonb_build_object('allowed',false,'reason','studio_previous_receipt_unresolved');end if;
 if exists(select 1 from public.ai_budget_reservations where item_id=p_item and kind=p_kind and provider=p_provider and created_at>=consent) then return jsonb_build_object('allowed',false,'reason','studio_confirmation_already_attempted');end if;
 return jsonb_build_object('allowed',true,'requested_at',consent);
end;$$;
revoke all on function public.infographic_confirmed_retry(uuid,text,text) from public,anon,authenticated;
grant execute on function public.infographic_confirmed_retry(uuid,text,text) to service_role;

