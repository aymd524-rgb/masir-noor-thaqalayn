-- Persist the incremental sync checkpoint only while the same lease is valid.
-- This prevents an expired invocation from overwriting a newer run's cursor.
create or replace function public.qf_save_content_sync_checkpoint(
  p_sync_key text,
  p_lock_id uuid,
  p_sync_token text,
  p_sync_sequence bigint,
  p_synced_at timestamptz
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_state public.qf_content_sync_state%rowtype;
begin
  select * into v_state
    from public.qf_content_sync_state
    where sync_key = p_sync_key
    for update;

  if not found
     or v_state.lock_id is distinct from p_lock_id
     or v_state.lock_expires_at is null
     or v_state.lock_expires_at <= now() then
    raise exception 'Content Sync lease invalid';
  end if;

  update public.qf_content_sync_state
    set sync_token = p_sync_token,
        sync_sequence = p_sync_sequence,
        last_synced_at = p_synced_at,
        updated_at = now()
    where sync_key = p_sync_key;

  return true;
end;
$$;

revoke all on function public.qf_save_content_sync_checkpoint(text, uuid, text, bigint, timestamptz)
  from public, anon, authenticated;
grant execute on function public.qf_save_content_sync_checkpoint(text, uuid, text, bigint, timestamptz)
  to service_role;
