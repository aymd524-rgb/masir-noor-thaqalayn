import { assertEquals, assertThrows } from "node:assert/strict";
import { trustedContentUrl } from "./trusted-content-url.ts";

const base = "https://apis.quran.foundation/content";

Deno.test("accepts relative and same-origin HTTPS Content Sync URLs", () => {
  assertEquals(
    trustedContentUrl("/api/v4/resources/sync?cursor=abc", base),
    "https://apis.quran.foundation/content/api/v4/resources/sync?cursor=abc",
  );
  assertEquals(
    trustedContentUrl("https://apis.quran.foundation/content/api/v4/resources/snapshots/mushafs/5", base),
    "https://apis.quran.foundation/content/api/v4/resources/snapshots/mushafs/5",
  );
});

Deno.test("rejects foreign origins, HTTP, and paths outside the content API", () => {
  for (const value of [
    "https://attacker.example/content/api/v4/resources/sync",
    "http://apis.quran.foundation/content/api/v4/resources/sync",
    "https://apis.quran.foundation/content-evil/api/v4/resources/sync",
    "https://apis.quran.foundation/oauth2/token",
  ]) {
    assertThrows(() => trustedContentUrl(value, base), Error);
  }
});

Deno.test("rejects embedded URL credentials even on a trusted origin", () => {
  assertThrows(
    () => trustedContentUrl("https://someone:secret@apis.quran.foundation/content/api/v4/resources/sync", base),
    Error,
  );
});
