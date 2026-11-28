# Mushaf content source and distribution requirements

## Current source snapshot status

The manual Mushaf snapshot workflow fetches Quran Foundation API content into the temporary GitHub Actions runner for validation. The generated Quran text must not be committed to this public repository or uploaded as a downloadable workflow artifact.

## Requirements before enabling the full reader

1. Serve Quran Foundation content only within the application's end-user experience.
2. Use the supported Content Sync APIs and refresh synchronized content at least every 7 days.
3. Keep any server-side cache within the applicable storage limit; do not make a public dataset, download, package, or data feed from the content.
4. Keep API credentials on the server/Edge Function; never expose a client secret in the browser or repository.
5. Display the required attribution: "Quran data provided by Quran Foundation." Credit any translations, tafsir, and recitations by their specific source/edition.
6. Confirm the exact Mushaf edition and any edition-specific rights before using it. The API terms do not automatically grant redistribution rights for a separate publisher's edition.

## References

- Quran Foundation Developer Terms: https://api-docs.quran.com/legal/developer-terms/
- Quran Foundation FAQ (commercial use, storage, and public repositories): https://api-docs.quran.com/docs/tutorials/faq/
- Content API quickstart (server-side credentials): https://api-docs.quran.com/docs/quickstart/

This document is a project implementation checklist, not legal advice. The source snapshot is not production-ready or licensed for public redistribution.
