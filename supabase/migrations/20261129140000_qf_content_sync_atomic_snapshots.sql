-- Serialize Content Sync runs and activate snapshots atomically.
alter table public.qf_content_sync_state
  add column if not exists lock_id uuid,
  add column if not exists lock_expires_at timestamptz;

create table if not exists public.qf_content_sync_stage (
  sync_run_id uuid not null,
  resource_group text not null,
  resource_id bigint not null,
  record_type text not null,
  record_key text not null,
  record_data jsonb not null,
  updated_at timestamptz not null default now(),
  primary key (sync_run_id, resource_group, resource_id, record_type, record_key)
);
alter table public.qf_content_sync_stage enable row level security;
revoke all on table public.qf_content_sync_stage from anon, authenticated;
grant all on table public.qf_content_sync_stage to service_role;

create or replace function public.qf_acquire_content_sync_lease(p_sync_key text, p_lock_id uuid)
returns boolean language plpgsql security definer set search_path = ''
as $$
declare v_locked boolean;
begin
  insert into public.qf_content_sync_state(sync_key, lock_id, lock_expires_at, updated_at)
  values (p_sync_key, p_lock_id, now() + interval '5 minutes', now())
  on conflict (sync_key) do update
    set lock_id = excluded.lock_id,
        lock_expires_at = excluded.lock_expires_at,
        updated_at = now()
    where public.qf_content_sync_state.lock_expires_at is null
       or public.qf_content_sync_state.lock_expires_at < now();
  select lock_id = p_lock_id into v_locked
    from public.qf_content_sync_state where sync_key = p_sync_key;
  return coalesce(v_locked, false);
end;
$$;

create or replace function public.qf_renew_content_sync_lease(p_sync_key text, p_lock_id uuid)
returns boolean language plpgsql security definer set search_path = ''
as $$
declare v_count integer;
begin
  update public.qf_content_sync_state
    set lock_expires_at = now() + interval '5 minutes', updated_at = now()
    where sync_key = p_sync_key and lock_id = p_lock_id
      and lock_expires_at > now();
  get diagnostics v_count = row_count;
  return v_count = 1;
end;
$$;

create or replace function public.qf_release_content_sync_lease(p_sync_key text, p_lock_id uuid)
returns boolean language plpgsql security definer set search_path = ''
as $$
declare v_count integer;
begin
  update public.qf_content_sync_state
    set lock_id = null, lock_expires_at = null, updated_at = now()
    where sync_key = p_sync_key and lock_id = p_lock_id;
  get diagnostics v_count = row_count;
  return v_count = 1;
end;
$$;

create or replace function public.qf_activate_content_sync_snapshot(
  p_sync_key text, p_lock_id uuid, p_sync_run_id uuid,
  p_resource_group text, p_resource_id bigint
)
returns boolean language plpgsql security definer set search_path = ''
as $$
declare
  v_state public.qf_content_sync_state%rowtype;
  v_count bigint;
begin
  select * into v_state from public.qf_content_sync_state
    where sync_key = p_sync_key for update;
  if not found or v_state.lock_id is distinct from p_lock_id
     or v_state.lock_expires_at is null
     or v_state.lock_expires_at <= now() then
    raise exception 'Content Sync lease invalid';
  end if;

  select count(*) into v_count from public.qf_content_sync_stage
    where sync_run_id = p_sync_run_id
      and resource_group = p_resource_group and resource_id = p_resource_id;
  if v_count = 0 then raise exception 'Empty staged snapshot'; end if;

  delete from public.qf_content_sync_records
    where resource_group = p_resource_group and resource_id = p_resource_id;
  insert into public.qf_content_sync_records
    (resource_group, resource_id, record_type, record_key, record_data, updated_at)
  select resource_group, resource_id, record_type, record_key, record_data, updated_at
    from public.qf_content_sync_stage
    where sync_run_id = p_sync_run_id
      and resource_group = p_resource_group and resource_id = p_resource_id;
  delete from public.qf_content_sync_stage
    where sync_run_id = p_sync_run_id
      and resource_group = p_resource_group and resource_id = p_resource_id;
  return true;
end;
$$;

revoke all on function public.qf_acquire_content_sync_lease(text, uuid) from public, anon, authenticated;
revoke all on function public.qf_renew_content_sync_lease(text, uuid) from public, anon, authenticated;
revoke all on function public.qf_release_content_sync_lease(text, uuid) from public, anon, authenticated;
revoke all on function public.qf_activate_content_sync_snapshot(text, uuid, uuid, text, bigint) from public, anon, authenticated;
grant execute on function public.qf_acquire_content_sync_lease(text, uuid) to service_role;
grant execute on function public.qf_renew_content_sync_lease(text, uuid) to service_role;
grant execute on function public.qf_release_content_sync_lease(text, uuid) to service_role;
grant execute on function public.qf_activate_content_sync_snapshot(text, uuid, uuid, text, bigint) to service_role;
