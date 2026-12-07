import { strict as assert } from "node:assert";
import { resolveMushafPageLineCount, resolveSurahMarkerLines } from "./mushaf-layout.ts";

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
