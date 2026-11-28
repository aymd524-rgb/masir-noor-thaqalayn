-- Server-side Quran Foundation Content Sync cache.
-- Quran text is stored only as an approved Content Sync copy; public roles cannot read these tables.
create table if not exists public.qf_content_sync_state (
  sync_key text primary key,
  sync_token text,
  sync_sequence bigint,
  last_synced_at timestamptz,
  updated_at timestamptz not null default now()
);

create table if not exists public.qf_content_sync_records (
  resource_group text not null,
  resource_id bigint not null,
  record_type text not null,
  record_key text not null,
  record_data jsonb not null,
  updated_at timestamptz not null default now(),
  primary key (resource_group, resource_id, record_type, record_key)
);

create index if not exists qf_content_sync_records_resource_idx
  on public.qf_content_sync_records (resource_group, resource_id, record_type);

create index if not exists qf_mushaf_word_page_idx
  on public.qf_content_sync_records ((record_data ->> 'mushaf_id'), (record_data ->> 'page_number'))
  where resource_group = 'mushafs' and record_type = 'mushaf_word';

create index if not exists qf_mushaf_page_idx
  on public.qf_content_sync_records ((record_data ->> 'mushaf_id'), (record_data ->> 'page_number'))
  where resource_group = 'mushafs' and record_type = 'mushaf_page';

alter table public.qf_content_sync_state enable row level security;
alter table public.qf_content_sync_records enable row level security;

revoke all on table public.qf_content_sync_state from anon, authenticated;
revoke all on table public.qf_content_sync_records from anon, authenticated;
grant all on table public.qf_content_sync_state to service_role;
grant all on table public.qf_content_sync_records to service_role;
