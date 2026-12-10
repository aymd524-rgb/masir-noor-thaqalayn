# Mushaf ID 5 layout audit

Date: 2026-12-03

## Finding

The current reader branch requests Quran Foundation Content Sync resources
`quran_core:1;mushafs:5` and labels the result as a 604-page KFGQPC Hafs
Mushaf. This must not be treated as proof of an exact 15-line printed-page
reproduction.

The current Quran Foundation font-rendering guide identifies:

- Mushaf ID 5 as **QPC Hafs**, Unicode text rendered with the
  `UthmanicHafs1Ver18` font.
- Mushaf IDs 1 and 2 as QCF V2 / QCF V1 glyph-based layouts.
- Mushaf ID 19 as QCF V4 Tajweed.
- QCF V2 as the recommended option when pixel-perfect physical Mushaf layout
  is required.

The same guide's exact empty-line heading algorithm is explicitly documented
for the 15-line QCF Mushafs (IDs 1, 2, and 19). It does not establish that the
same line/heading assumptions apply to ID 5.

Official references checked on 2026-12-03:

- https://api-docs.quran.foundation/docs/tutorials/fonts/font-rendering/
- https://api-docs.quran.foundation/docs/tutorials/fonts/page-layout/
- https://api-docs.quran.foundation/docs/tutorials/content-sync/getting-started/

## Consequence for this branch

The existing ID 5 reader code derives surah headings and basmala positions
with a heuristic based on the first ayah line and the previous line. That
heuristic is not yet validated against ID 5's actual page records and a
licensed physical reference. CI passing does not prove that the rendered
pages match the printed Mushaf.

Do not merge or deploy this reader as an exact 15-line Mushaf until this
edition/layout question is resolved.

## Required decision and validation

1. Confirm which edition the product must reproduce:
   - ID 5 QPC Hafs Unicode, if the priority is Unicode Uthmanic text and an
     independently validated page layout; or
   - ID 1 QCF V2 (or another explicitly supported QCF edition), if the
     priority is Quran Foundation's documented pixel-perfect 15-line layout.
2. Do not silently switch IDs: the text fields, font strategy, page records,
   and licensing/credit requirements differ.
3. For the selected ID, inspect the actual full production Content Sync
   snapshot and metadata. Verify all 604 pages, line counts, heading/basmala
   positions, and word order against authorized reference pages.
4. Only then enable the production reader source and remove the demo-state
   warning.

## Current release status

This is a documentation audit only. No Supabase migration, Edge Function,
production data, or published site was changed. The PR remains a draft.
