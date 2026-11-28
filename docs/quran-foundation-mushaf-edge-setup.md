# Quran Foundation Mushaf page source

This integration keeps Quran text out of the public Git repository and returns reader-ready 15-line page data through the `mushaf-page` Supabase Edge Function.

## Design

- Reads KFGQPC Hafs Mushaf ID `5` (604-page edition) from the Quran Foundation Content API.
- Requests word-level QPC Hafs text and line/page positions, then returns the page's 15 display lines to the reader.
- Uses server-side OAuth client credentials. `QF_CLIENT_SECRET` must never be placed in frontend variables, GitHub files, or chat messages.
- The Edge Function uses a 30-minute in-memory cache and a basic per-IP request limit. It does not write Quran text to the database or create a downloadable source artifact.
- Full Quran access requires approved production credentials. Quran Foundation prelive contains only Al-Fatihah and Al-Baqarah, so prelive is not a full-reader configuration.

## Quran Foundation credentials

1. In Quran Foundation Developer Console, create/configure a **Backend/server** app.
2. Request production Content API permission for `content.quran.read`. If the issued credential uses the older `content` scope, set `QF_SCOPE=content` instead.
3. Keep the production client ID and secret on Supabase Edge Function server settings only.

Official documentation:
- [Content API quickstart](https://api-docs.quran.foundation/docs/quickstart/)
- [By Page API](https://api-docs.quran.foundation/docs/content_apis_versioned/4.0.0/verses-by-page-number/)
- [Developer Terms](https://api-docs.quran.foundation/legal/developer-terms/)

## Supabase function environment

Set these values in Supabase Edge Function secrets/environment (not in the frontend):

- `QF_CLIENT_ID` — server app client ID
- `QF_CLIENT_SECRET` — server app secret
- `QF_ENV` — `production` after production access is approved; use `prelive` only for testing pages 1–2
- `QF_SCOPE` — normally `content.quran.read`; use `content` only for credentials granted that scope
- `MUSHAF_ALLOWED_ORIGINS` — comma-separated approved app origins; defaults include the current Lovable production and preview domains

## Frontend build setting

Set the Lovable build environment variable `VITE_MUSHAF_SOURCE=qf-edge` only after the Edge Function is deployed and the server credentials are configured. The default source remains a text-free demonstration frame until then.

## Validation before release

- Verify pages 1, 2, 3, 42, 300, and 604 against the exact physical 15-line Hafs mushaf.
- Confirm each response has exactly 15 lines, correct page/ayah boundaries, verse-end markers, surah headings, and basmala placement.
- Confirm the function never logs tokens or returns credentials.
- Confirm production credentials are approved and no prelive-only dataset is used for the public 604-page reader.
- Check the app attribution and automatic browser-translation suppression in the rendered Qur'an container.
