import { strict as assert } from "node:assert";
import { resolveMushafPageLineCount, resolveSurahMarkerLines, resolveTrailingSurahMarkerLines } from "./mushaf-layout.ts";
import { resolveSyncUntilSequence } from "./content-sync-sequence.ts";

Deno.test("preserves all 15 source line slots on opening and regular pages", () => {
  assert.equal(resolveMushafPageLineCount(1, 8, 15), 15);
  assert.equal(resolveMushafPageLineCount(2, 7, 15), 15);
  assert.equal(resolveMushafPageLineCount(76, 14, 15), 15);
  assert.equal(resolveMushafPageLineCount(604, 15, 15), 15);
});

Deno.test("rejects metadata or line positions that cannot represent the 15-line edition", () => {
  assert.throws(() => resolveMushafPageLineCount(3, 8, 8), Error);
  assert.throws(() => resolveMushafPageLineCount(3, 0, 15), Error);
  assert.throws(() => resolveMushafPageLineCount(3, 16, 15), Error);
  assert.throws(() => resolveMushafPageLineCount(605, 15, 15), Error);
});

Deno.test("places the opening Al-Fatihah heading once and avoids a duplicate basmala", () => {
  assert.deepEqual(resolveSurahMarkerLines(1, 1, 3), {
    headerIndex: 0,
    basmalaIndex: null,
  });
});

Deno.test("places headings and basmala in the reserved lines before a surah", () => {
  assert.deepEqual(resolveSurahMarkerLines(2, 2, 3), {
    headerIndex: 0,
    basmalaIndex: 1,
  });
  assert.deepEqual(resolveSurahMarkerLines(187, 9, 2), {
    headerIndex: 0,
    basmalaIndex: null,
  });
  assert.deepEqual(resolveSurahMarkerLines(2, 2, 1), {
    headerIndex: null,
    basmalaIndex: null,
  });
});

Deno.test("requires a valid and consistent sync sequence across pages", () => {
  assert.equal(resolveSyncUntilSequence(null, 120), 120);
  assert.equal(resolveSyncUntilSequence(120, 120), 120);
  assert.throws(() => resolveSyncUntilSequence(null, null), Error);
  assert.throws(() => resolveSyncUntilSequence(null, "120"), Error);
  assert.throws(() => resolveSyncUntilSequence(null, -1), Error);
  assert.throws(() => resolveSyncUntilSequence(null, 1.5), Error);
  assert.throws(() => resolveSyncUntilSequence(120, 121), Error);
});

Deno.test("places a next-surah heading in the final available line", () => {
  // QPC reference anchor: page 76 ends Aal Imran on line 14; An-Nisa heading uses line 15.
  assert.deepEqual(resolveTrailingSurahMarkerLines(15, 13, 4), {
    headerIndex: 14,
    basmalaIndex: null,
  });
  assert.deepEqual(resolveTrailingSurahMarkerLines(15, 12, 4), {
    headerIndex: 13,
    basmalaIndex: 14,
  });
  // Surah At-Tawbah has no basmala.
  assert.deepEqual(resolveTrailingSurahMarkerLines(15, 12, 9), {
    headerIndex: 13,
    basmalaIndex: null,
  });
  assert.deepEqual(resolveTrailingSurahMarkerLines(15, 10, 4), {
    headerIndex: null,
    basmalaIndex: null,
  });
});
