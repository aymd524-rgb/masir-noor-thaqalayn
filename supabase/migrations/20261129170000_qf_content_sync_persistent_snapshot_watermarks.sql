-- Persist each resource's snapshot sequence so subsequent sync runs do not
-- replay changes already included in a current-at-fetch snapshot.
create table if not exists public.qf_content_sync_resource_state (
  resource_group text not null,
  resource_id bigint not null,
  snapshot_sequence bigint not null check (snapshot_sequence >= 0),
  updated_at timestamptz not null default now(),
  primary key (resource_group, resource_id)
);

alter table public.qf_content_sync_resource_state enable row level security;
revoke all on table public.qf_content_sync_resource_state from anon, authenticated;
grant all on table public.qf_content_sync_resource_state to service_role;

-- Replace the previous RPC signature so the snapshot's sequence watermark is
-- committed atomically with the replacement rows.
drop function if exists public.qf_activate_content_sync_snapshot(text, uuid, uuid, text, bigint);

create function public.qf_activate_content_sync_snapshot(
  p_sync_key text,
  p_lock_id uuid,
  p_sync_run_id uuid,
  p_resource_group text,
  p_resource_id bigint,
  p_snapshot_sequence bigint
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_state public.qf_content_sync_state%rowtype;
  v_count bigint;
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

  if p_snapshot_sequence is null or p_snapshot_sequence < 0 then
    raise exception 'Invalid snapshot sequence watermark';
  end if;

  select count(*) into v_count
    from public.qf_content_sync_stage
    where sync_run_id = p_sync_run_id
      and resource_group = p_resource_group
      and resource_id = p_resource_id;

  if v_count = 0 then
    raise exception 'Empty staged snapshot';
  end if;

  delete from public.qf_content_sync_records
    where resource_group = p_resource_group
      and resource_id = p_resource_id;

  insert into public.qf_content_sync_records
    (resource_group, resource_id, record_type, record_key, record_data, updated_at)
  select resource_group, resource_id, record_type, record_key, record_data, updated_at
    from public.qf_content_sync_stage
    where sync_run_id = p_sync_run_id
      and resource_group = p_resource_group
      and resource_id = p_resource_id;

  delete from public.qf_content_sync_stage
    where sync_run_id = p_sync_run_id
      and resource_group = p_resource_group
      and resource_id = p_resource_id;

  insert into public.qf_content_sync_resource_state
    (resource_group, resource_id, snapshot_sequence, updated_at)
  values
    (p_resource_group, p_resource_id, p_snapshot_sequence, now())
  on conflict (resource_group, resource_id)
  do update set snapshot_sequence = excluded.snapshot_sequence,
                updated_at = excluded.updated_at;

  return true;
end;
$$;

revoke all on function public.qf_activate_content_sync_snapshot(text, uuid, uuid, text, bigint, bigint)
  from public, anon, authenticated;
grant execute on function public.qf_activate_content_sync_snapshot(text, uuid, uuid, text, bigint, bigint)
  to service_role;

-- RESOURCE_DELETE also clears the persisted snapshot watermark. Recreate the
-- fenced mutation RPC so the row removal and watermark removal are atomic.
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
    delete from public.qf_content_sync_resource_state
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
