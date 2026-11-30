import { strict as assert } from "node:assert";
import { trustedContentUrl } from "./trusted-content-url.ts";

const base = "https://apis.quran.foundation/content";

Deno.test("accepts relative and same-origin HTTPS Content Sync URLs", () => {
  assert.equal(
    trustedContentUrl("/api/v4/resources/sync?cursor=abc", base),
    "https://apis.quran.foundation/content/api/v4/resources/sync?cursor=abc",
  );
  assert.equal(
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
    "https://apis.quran.foundation/content/../oauth2/token",
    "https://apis.quran.foundation/content/%2e%2e/oauth2/token",
    "javascript:alert(1)",
  ]) {
    assert.throws(() => trustedContentUrl(value, base), Error);
  }
});

Deno.test("rejects embedded URL credentials even on a trusted origin", () => {
  assert.throws(
    () => trustedContentUrl("https://someone:secret@apis.quran.foundation/content/api/v4/resources/sync", base),
    Error,
  );
});
