-- Fence incremental mutations inside the same transaction that checks the lease.
-- A stale invocation must not mutate active records after its lease expires or is replaced.
create or replace function public.qf_apply_content_sync_mutation(
  p_sync_key text,
  p_lock_id uuid,
  p_resource_group text,
  p_resource_id bigint,
  p_mutation_type text,
  p_record_type text default null,
  p_record_key text default null,
  p_record_data jsonb default null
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

  if p_mutation_type = 'RESOURCE_DELETE' then
    delete from public.qf_content_sync_records
      where resource_group = p_resource_group
        and resource_id = p_resource_id;
  elsif p_mutation_type in ('ROW_CREATE', 'ROW_UPDATE') then
    if p_record_type is null or p_record_key is null or p_record_data is null then
      raise exception 'Invalid Content Sync row mutation';
    end if;
    insert into public.qf_content_sync_records
      (resource_group, resource_id, record_type, record_key, record_data, updated_at)
    values
      (p_resource_group, p_resource_id, p_record_type, p_record_key, p_record_data, now())
    on conflict (resource_group, resource_id, record_type, record_key)
    do update set record_data = excluded.record_data, updated_at = excluded.updated_at;
  elsif p_mutation_type = 'ROW_DELETE' then
    if p_record_type is null or p_record_key is null then
      raise exception 'Invalid Content Sync row deletion';
    end if;
    delete from public.qf_content_sync_records
      where resource_group = p_resource_group
        and resource_id = p_resource_id
        and record_type = p_record_type
        and record_key = p_record_key;
  else
    raise exception 'Unsupported Content Sync mutation';
  end if;

  return true;
end;
$$;

revoke all on function public.qf_apply_content_sync_mutation(text, uuid, text, bigint, text, text, text, jsonb)
  from public, anon, authenticated;
grant execute on function public.qf_apply_content_sync_mutation(text, uuid, text, bigint, text, text, text, jsonb)
  to service_role;
