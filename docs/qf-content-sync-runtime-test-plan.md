# Quran Foundation Mushaf Content Sync — Runtime Release Gate

This checklist is for a **disposable Supabase project**, never the production project. Do not copy production user data into the test project.

## Setup
- [ ] Create a fresh disposable Supabase project and record its project ref.
- [ ] Check the branch/project cost before creating it. Do not proceed with nonzero charges without the user's explicit approval.
- [ ] Apply the four migrations in timestamp order:
  1. `20261129123000_quran_foundation_content_sync.sql`
  2. `20261129140000_qf_content_sync_atomic_snapshots.sql`
  3. `20261129153000_qf_content_sync_fenced_mutations.sql`
  4. `20261129160000_qf_content_sync_fenced_checkpoint.sql`
- [ ] Deploy `mushaf-sync` and `mushaf-page` only to that test project.
- [ ] Configure QF OAuth credentials and sync secret as server-side function secrets. Never put them in the frontend or logs.
- [ ] Confirm the QF app is approved for the exact Content Sync resources and intended use before production sync.
- [ ] Use the matching QF environment and credentials for every sync and snapshot URL. Prelive's Quran dataset is limited to Al-Fatihah and Al-Baqarah; a prelive smoke test does **not** validate the complete Quran or 604-page Mushaf. Full-corpus validation requires approved production Content Sync access.

## Sync / lease tests
- [ ] First bootstrap completes and returns a final sync token.
- [ ] Confirm active rows include the expected resource records for `quran_core:1` and `mushafs:5`.
- [ ] A second concurrent invocation receives HTTP 409 while the first holds the lease.
- [ ] Force a run to fail during staging; the previous active snapshot remains readable and staging rows are cleaned up.
- [ ] Force failure after lease expiry; stale invocation cannot activate a snapshot, apply a row mutation, or save a checkpoint.
- [ ] Acquire a new lease after expiry; old lock ID cannot renew, mutate, activate, checkpoint, or release the new lease.
- [ ] Empty snapshot is rejected and active rows remain unchanged.
- [ ] Snapshot containing malformed records is rejected before activation.
- [ ] Resource invalidation replaces only that resource atomically.
- [ ] Incremental create/update/delete and resource-delete mutations are idempotent when replayed before checkpoint.
- [ ] Checkpoint is written only after all pages/mutations complete; simulated error before checkpoint leaves the prior token intact.
- [ ] `RESOURCE_UPDATE` is treated as a freshness marker without deleting/replacing resource rows.
- [ ] Cleanup failure is observable in test logs without exposing credentials, token values, or Quran text.

## Reader validation
Compare the API response with an authorized reference rendering of Mushaf ID 5:
- [ ] Pages 1, 2, 76, 77, and 604.
- [ ] Verify actual `mushaf` metadata `lines_per_page` and chapter `bismillah_pre`.
- [ ] Verify word records' `page_number`, `line_number`, `position_in_page`, `position_in_line`, `verse_id`, and `char_type_name` fields.
- [ ] Verify surah headings and basmala positions at page starts and cross-page transitions.
- [ ] Confirm all page responses have 15 API slots and the UI displays the intended opening-page layout.
- [ ] Confirm cache invalidation/expiry behavior after a successful sync and when sync becomes overdue.
- [ ] Confirm unauthorized origins are rejected and allowed app origins can read the page.
- [ ] Confirm rate-limit behavior under the deployed runtime; the in-memory limiter is best-effort and must not be treated as a durable global limit.

## Production gate
Do not merge or deploy until the above checks have recorded pass/fail evidence, the official QF payload shape has been verified, and the reader is switched to the server source only after end-to-end page comparison. Production migration and function deployment are separate, explicitly reviewed steps.
