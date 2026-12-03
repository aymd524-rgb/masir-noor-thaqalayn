import { describe, expect, it } from "vitest";
import { prototypeSource, SNAPSHOT_PAGES } from "@/lib/mushaf/sources";

describe("public Mushaf prototype", () => {
  it("does not bundle Quran Foundation text or page data", () => {
    expect(SNAPSHOT_PAGES).toEqual([]);
  });

  it("keeps page 1 and page 2 as text-free 15-line frames until an approved source is connected", async () => {
    for (const page of [1, 2]) {
      const data = await prototypeSource.getPage(page);
      expect(data.page).toBe(page);
      expect(data.lines).toHaveLength(15);
      expect(data.lines.some((line) => line.kind === "ayah")).toBe(false);
      expect(data.provenance).toBeUndefined();
    }
  });

  it("preserves surah header and basmala placeholders without verse text", async () => {
    const page1 = await prototypeSource.getPage(1);
    const page2 = await prototypeSource.getPage(2);
    expect(page1.lines[0]?.kind).toBe("surah-header");
    expect(page1.lines[1]?.kind).toBe("placeholder");
    expect(page2.lines[0]?.kind).toBe("surah-header");
    expect(page2.lines[1]?.kind).toBe("basmala");
    expect(page2.lines[2]?.kind).toBe("placeholder");
  });
});
