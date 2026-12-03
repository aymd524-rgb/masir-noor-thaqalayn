# Quran Foundation Mushaf Content Sync — Runtime Release Gate

This checklist is for a **disposable Supabase project**, never the production project. Do not copy production user data into the test project.

## Setup
- [ ] Create a fresh disposable Supabase project and record its project ref.
- [ ] Check the branch/project cost before creating it. Do not proceed with nonzero charges without the user's explicit approval.
- [ ] Apply the five migrations in timestamp order:
  1. `20261129123000_quran_foundation_content_sync.sql`
  2. `20261129140000_qf_content_sync_atomic_snapshots.sql`
  3. `20261129153000_qf_content_sync_fenced_mutations.sql`
  4. `20261129160000_qf_content_sync_fenced_checkpoint.sql`
  5. `20261129170000_qf_content_sync_persistent_snapshot_watermarks.sql`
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
- [ ] Snapshot sequence watermark: when a fetched snapshot has `sync_sequence = N`, mutations with `sequence <= N` are not replayed over that snapshot, while mutations with `sequence > N` are applied in ascending sequence order.
- [ ] Persistent watermark across invocations: fetch a snapshot with `N > sync_until_sequence`, complete/checkpoint the run, then start a separate sync invocation. Confirm changes with sequence `<= N` are still skipped and changes `> N` are applied.
- [ ] Verify snapshot replacement and its `snapshot_sequence` watermark commit atomically; failed activation must leave both prior rows and prior watermark intact.
- [ ] Verify `RESOURCE_DELETE` removes the resource's records and persisted watermark in the same fenced transaction.
- [ ] Reject missing/invalid mutation sequence when a resource snapshot watermark exists; do not advance the checkpoint on ambiguous ordering.
- [ ] Checkpoint is written only after all pages/mutations complete; simulated error before checkpoint leaves the prior token intact.
- [ ] `RESOURCE_UPDATE` is treated as a freshness marker without deleting/replacing resource rows.
- [ ] Unexpected resource group/ID and unknown mutation type fail the run without advancing the checkpoint.
- [ ] Cleanup failure is observable in test logs without exposing credentials, token values, or Quran text.

## Reader validation
Compare the API response with an authorized reference rendering of Mushaf ID 5:
- [ ] Confirm the official Quran Foundation CDN font URL documented for QPC Hafs (`https://verses.quran.foundation/fonts/quran/hafs/uthmanic_hafs/UthmanicHafs1Ver18.woff2`) returns HTTP 200, the browser reports `Mushaf Uthmani` loaded, and the page renders with the intended glyphs; the CDN request is external and CI does not verify its availability.
- [ ] Confirm the adjacent KFGQPC license text at `public/fonts/UthmanicHafs-LICENSE.txt` is shipped with the app and that the font is not modified.
- [ ] Pages 1, 2, 76, 77, and 604.
- [ ] Verify actual `mushaf` metadata `lines_per_page` and chapter `bismillah_pre`.
- [ ] Verify word records' `page_number`, `line_number`, `position_in_page`, `position_in_line`, `verse_id`, and `char_type_name` fields.
- [ ] Verify surah headings and basmala positions at page starts and cross-page transitions.
- [ ] Confirm all page responses have 15 API slots and the UI displays the intended opening-page layout.
- [ ] Confirm cache invalidation/expiry behavior after a successful sync and when sync becomes overdue.
- [ ] Confirm unauthorized origins are rejected and allowed app origins can read the page.
- [ ] Confirm rate-limit behavior under the deployed runtime; the in-memory limiter is best-effort and must not be treated as a durable global limit.

### Known reference anchors (cross-check against the bundled QPC reference snapshot)

These are visual/layout anchors from the independent QPC Hafs reference snapshot, not proof of the live Quran Foundation Content Sync payload. Use them to detect obvious line-placement regressions; final acceptance still requires comparison with an authorized official Mushaf ID 5 rendering.

- Page 1: Al-Fatihah heading on line 1; first ayah words begin on line 2. Basmala is part of Al-Fatihah ayah 1 and must not be duplicated as a separate line.
- Page 2: Al-Baqarah heading on line 1, basmala on line 2, and first ayah begins on line 3.
- Page 76: Aal Imran 3:200 ends on line 14; An-Nisa heading may occupy line 15.
- Page 77: basmala on line 1; An-Nisa 4:1 begins on line 2. Do not duplicate the An-Nisa heading if it is already on page 76.
- Page 604: the final three surahs begin on lines 3, 7, and 12; their heading/basmala spacing should match the reference layout.

For each anchor, record the returned line kind and first/last verse key, and capture a screenshot of the rendered page. If the official Content Sync metadata or authorized reference differs from this snapshot, follow the official ID 5 reference and update this checklist rather than forcing the heuristic.

## Production gate
Do not merge or deploy until the above checks have recorded pass/fail evidence, the official QF payload shape has been verified, and the reader is switched to the server source only after end-to-end page comparison. Production migration and function deployment are separate, explicitly reviewed steps.
