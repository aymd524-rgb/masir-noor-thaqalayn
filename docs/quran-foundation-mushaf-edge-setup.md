# Quran Foundation Mushaf Content Sync

The public reader must not bundle raw Quran text in the Git repository or return a raw content dataset. This integration uses Quran Foundation **Content Sync** and stores the approved sync copy server-side. The `mushaf-page` function returns only reader-ready page lines.

## Content resources

The sync filter is `quran_core:1;mushafs:5`:

- `quran_core:1` — canonical verse/word and navigation records.
- `mushafs:5` — KFGQPC Hafs Mushaf layout, positioned words, and page boundaries (604-page edition).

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

## Supabase setup

Apply migration `20261129123000_quran_foundation_content_sync.sql` before deploying the functions. The tables have RLS enabled and no client-role policies; only the server-side service key can access them.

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

1. Deploy `mushaf-sync` and `mushaf-page` after the migration and secrets are set.
2. Invoke `mushaf-sync` once with a POST request and `Authorization: Bearer <MUSHAF_SYNC_SECRET>`. It bootstraps the two Content Sync resources and stores the final sync token only after all pages/snapshots finish.
3. Enable `pg_cron` and `pg_net` in Supabase Extensions.
4. Store the project URL and the sync secret in Supabase Vault. Schedule `mushaf-sync` every 3 days (more often than the required 7-day maximum) using `net.http_post`; use the Vault secret in the Authorization header. Supabase's official [Edge Function scheduling guide](https://supabase.com/docs/guides/functions/schedule-functions) shows the Vault + Cron pattern.
5. Check Cron job runs and the `qf_content_sync_state.last_synced_at` value. The reader returns an unavailable state if the sync is missing or overdue.

## Frontend activation

Set the Lovable build environment variable `VITE_MUSHAF_SOURCE=qf-edge` only after the migration, Edge Functions, production credentials, and first successful Content Sync are complete. Until then, the default is a text-free demonstration frame.

## Release validation

- Compare pages 1, 2, 3, 42, 300, and 604 with the exact physical KFGQPC Hafs 15-line mushaf.
- Confirm exactly 15 slots, correct verse/page boundaries, source ayah markers, surah headings, and basmala placement.
- Confirm sync occurs within 7 days whenever Quran Foundation is reachable.
- Confirm no OAuth token, client secret, sync token, or service key is logged or returned.
- Confirm Quran Foundation attribution and browser-translation suppression are present in the reader.
