import { demoSource, prototypeSource, SNAPSHOT_PAGES } from "./sources";

describe("Mushaf page sources", () => {
  it("does not bundle Quran text in the public prototype", () => {
    expect(SNAPSHOT_PAGES).toEqual([]);
    expect(prototypeSource.demo).toBe(true);
  });

  it("uses text-free placeholder lines until an approved source is connected", async () => {
    for (const page of [1, 2, 3, 100, 604]) {
      const data = await prototypeSource.getPage(page);
      expect(data.page).toBe(page);
      expect(data.provenance).toBeUndefined();
      expect(data.lines).toHaveLength(15);
      expect(data.lines.some((line) => line.kind === "ayah")).toBe(false);
    }
  });

  it("keeps the generic demo source free of verse text", async () => {
    const data = await demoSource.getPage(42);
    expect(data.page).toBe(42);
    expect(data.provenance).toBeUndefined();
    expect(data.lines).toHaveLength(15);
    expect(data.lines.some((line) => line.kind === "ayah")).toBe(false);
  });
});
