# Quran Foundation Mushaf Content Sync

The public reader must not bundle raw Quran text in the Git repository or return a raw content dataset. This integration uses Quran Foundation **Content Sync** and stores the approved sync copy server-side. The `mushaf-page` function returns only reader-ready page lines.

## Content resources

The sync filter is `quran_core:1;mushafs:5`:

- `quran_core:1` — canonical verse/word and navigation records.
- `mushafs:5` — KFGQPC Hafs Mushaf layout, positioned words, and page boundaries (604-page edition). Quran Foundation's ID table distinguishes this from `mushafs:4` (Uthmani Hafs); this project intentionally uses ID 5 for the KFGQPC edition.

The `mushaf-sync` function handles initial snapshots and incremental mutations. It stores the private sync token in Supabase and applies snapshot replacement, row upserts, and row deletions. The `mushaf-page` function reads only the stored Content Sync records; it does not call the ordinary by-page API.

## Quran Foundation access

1. In Quran Foundation Developer Console, configure a **Backend/server** application.
2. Request the production Content Sync permission, normally `content.sync.read`. If the existing credential has the legacy `content` scope, set `QF_SCOPE=content` instead.
3. Production access is required for the complete 604-page public reader. Prelive is limited to Al-Fatihah and Al-Baqarah.

Official references:
- [Content Sync guide](https://api-docs.quran.foundation/docs/tutorials/content-sync/getting-started/)
- [Sync endpoint](https://api-docs.quran.foundation/docs/content_apis_versioned/4.0.0/resources-sync/)
- [Snapshot endpoint](https://api-docs.quran.foundation/docs/content_apis_versioned/4.0.0/resources-snapshot/)
- [Developer Terms](https://api-docs.quran.foundation/legal/developer-terms/)

## KFGQPC font rendering (required)

The reader uses the QPC Hafs / KFGQPC Uthmanic Hafs v18 font for Mushaf ID 5. The official Quran Foundation font-rendering documentation provides this CDN asset:

`https://verses.quran.foundation/fonts/quran/hafs/uthmanic_hafs/UthmanicHafs1Ver18.woff2`

The stylesheet now loads that documented URL directly with `font-display: swap`; it no longer references a missing local `public/fonts/UthmanicHafs.woff2` binary. The app retains the adjacent KFGQPC license text at `public/fonts/UthmanicHafs-LICENSE.txt`. Amiri Quran remains a fallback only and is not proof of KFGQPC rendering.

Before release:
1. Confirm the official CDN request returns HTTP 200 from the deployed site and the browser reports `Mushaf Uthmani` loaded.
2. Visually compare glyphs and page anchors against an authorized reference for Mushaf ID 5.
3. Confirm the KFGQPC license text is included and comply with the font license and Quran Foundation attribution/developer-account terms applicable to the app.
4. Treat the CDN as an external runtime dependency; a green build alone does not confirm the font can be fetched.



## Supabase setup

Apply **all five migrations in timestamp order** before deploying the functions:

1. `20261129123000_quran_foundation_content_sync.sql` — creates the private Content Sync state and record tables.
2. `20261129140000_qf_content_sync_atomic_snapshots.sql` — adds the staging table, lease/lock RPCs, and atomic snapshot activation RPC.
3. `20261129153000_qf_content_sync_fenced_mutations.sql` — makes incremental row/resource mutations validate and lock the current lease in the same database transaction as each mutation.
4. `20261129160000_qf_content_sync_fenced_checkpoint.sql` — validates the lease in the same transaction that saves the sync token/checkpoint.
5. `20261129170000_qf_content_sync_persistent_snapshot_watermarks.sql` — persists each resource snapshot's sequence watermark atomically with activation, so later sync invocations do not replay mutations already represented by the snapshot.

The second through fifth migrations are required by `mushaf-sync`. The third prevents an invocation whose lease expired from applying an incremental mutation after another run has acquired the lock. The fourth prevents a stale invocation from overwriting the checkpoint after its lease expires. The fifth stores snapshot watermarks across invocations and clears them atomically when a resource is deleted. The tables have RLS enabled and no client-role policies; only the server-side secret key can access them.

Set these Edge Function secrets in Supabase Dashboard > Edge Functions > Secrets (never in frontend variables, GitHub files, or chat):

- `QF_CLIENT_ID` — Quran Foundation backend app client ID
- `QF_CLIENT_SECRET` — Quran Foundation server secret
- `QF_ENV` — `production` after access approval; `prelive` only for testing
- `QF_SCOPE` — normally `content.sync.read`; use `content` only if that is the scope the credential was granted
- `MUSHAF_SYNC_SECRET` — a long random secret used only to authorize the sync function
- `MUSHAF_ALLOWED_ORIGINS` — comma-separated approved app origins; defaults include the current Lovable production and preview domains

Deploy both functions:

- `mushaf-page` — public reader endpoint, with page validation, CORS allow-list, and basic per-IP throttling
- `mushaf-sync` — server-only sync endpoint; `verify_jwt` is disabled at the gateway because it validates the separate `MUSHAF_SYNC_SECRET` bearer token itself

## First sync and recurring sync

1. Confirm all five migrations completed successfully, then deploy `mushaf-sync` and `mushaf-page` after the secrets are set.
2. Invoke `mushaf-sync` once with a POST request and `Authorization: Bearer <MUSHAF_SYNC_SECRET>`. It bootstraps the two Content Sync resources and stores the final sync token only after all pages/snapshots finish.
3. Enable `pg_cron` and `pg_net` in Supabase Extensions.
4. Store the project URL and the same sync secret in Supabase Vault. Then schedule a daily job (4:00 UTC) using this pattern:

```sql
select vault.create_secret('https://pxwdfwozinxipvudupbl.supabase.co', 'project_url');
select vault.create_secret('<your MUSHAF_SYNC_SECRET value>', 'mushaf_sync_secret');

select cron.schedule(
  'quran-foundation-content-sync',
  '0 4 * * *',
  $$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'project_url') || '/functions/v1/mushaf-sync',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'mushaf_sync_secret')
    ),
    body := '{"action":"sync"}'::jsonb
  ) as request_id;
  $$
);
```

The secret placeholder must be replaced in the user's Supabase SQL editor; do not send it in chat or commit it. Supabase's official [Edge Function scheduling guide](https://supabase.com/docs/guides/functions/schedule-functions) documents the Vault + Cron pattern.

5. Check Cron job runs and `qf_content_sync_state.last_synced_at`. The reader returns an unavailable state if the sync is missing or overdue.

## Frontend activation

Set the Lovable build environment variable `VITE_MUSHAF_SOURCE=qf-edge` only after the migration, Edge Functions, production credentials, and first successful Content Sync are complete. Until then, the default is a text-free demonstration frame.

## Release validation

- Compare pages 1, 2, 3, 42, 300, and 604 with the exact physical KFGQPC Hafs 15-line mushaf.
- Confirm exactly 15 slots, correct verse/page boundaries, source ayah markers, surah headings, and basmala placement.
- Confirm sync occurs within 7 days whenever Quran Foundation is reachable.
- Confirm no OAuth token, client secret, sync token, or service key is logged or returned.
- Confirm Quran Foundation attribution and browser-translation suppression are present in the reader.
