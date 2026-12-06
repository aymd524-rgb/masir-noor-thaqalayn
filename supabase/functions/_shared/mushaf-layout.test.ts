import { strict as assert } from "node:assert";
import { resolveMushafPageLineCount } from "./mushaf-layout.ts";

Deno.test("uses the short opening frame only for the first two pages when source positions confirm it", () => {
  assert.equal(resolveMushafPageLineCount(1, 8, 15), 8);
  assert.equal(resolveMushafPageLineCount(2, 7, 15), 8);
  assert.equal(resolveMushafPageLineCount(2, 9, 15), 15);
  assert.equal(resolveMushafPageLineCount(3, 8, 15), 15);
});

Deno.test("rejects metadata or line positions that cannot represent the 15-line edition", () => {
  assert.throws(() => resolveMushafPageLineCount(3, 8, 8), Error);
  assert.throws(() => resolveMushafPageLineCount(3, 0, 15), Error);
  assert.throws(() => resolveMushafPageLineCount(3, 16, 15), Error);
  assert.throws(() => resolveMushafPageLineCount(605, 15, 15), Error);
});
