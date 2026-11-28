import { QPC_HAFS_SNAPSHOT } from "./data/qpc-hafs-snapshot";
import { getSupabase } from "@/lib/backend/supabase";
import { LINES_PER_PAGE, clampPage, pageRange } from "./metadata";
import type { MushafLine, MushafSource } from "./types";

/** Text-free demonstration frame. */
export const demoSource: MushafSource = {
  id: "demo",
  demo: true,
  name: "نمونه نمایشی",
  attribution: "فهرست سوره‌ها، شروع صفحات و اجزا: Tanzil.net (CC BY 3.0)",
  async getPage(page) {
    const p = clampPage(page);
    const lines: MushafLine[] = Array.from({ length: LINES_PER_PAGE }, () => ({ kind: "placeholder" }));
    const { start } = pageRange(p);
    if (start.ayah === 1) {
      lines[0] = { kind: "surah-header", surah: start.surah };
      if (start.surah !== 1 && start.surah !== 9) lines[1] = { kind: "basmala" };
    }
    return { page: p, lines };
  },
};

/** Public source data is deliberately text-free. */
export const SNAPSHOT_PAGES = Object.keys(QPC_HAFS_SNAPSHOT.pages).map(Number);

export const QPC_PROVENANCE = {
  label: "مصحف عثمانی حفص KFGQPC — دریافت زنده از Quran Foundation",
  attribution:
    "متن و شماره سطرها: Quran Foundation Content API، مصحف KFGQPC Hafs (شناسه ۵). فهرست‌ها: Tanzil.net (CC BY 3.0)",
};

type MushafPageResponse = {
  page: number;
  lines: MushafLine[];
  basmala: string[];
  provenance?: { label: string; attribution: string };
};

/** Fetches reader-ready page lines from our Supabase Edge Function; no Quran text is bundled in the client. */
export const quranFoundationEdgeSource: MushafSource = {
  id: "quran-foundation-edge",
  demo: false,
  name: "مصحف عثمانی حفص (اتصال سرور)",
  attribution: QPC_PROVENANCE.attribution,
  async getPage(page) {
    const p = clampPage(page);
    const sb = getSupabase();
    if (!sb) throw new Error("اتصال سرور مصحف هنوز تنظیم نشده است.");
    const { data, error } = await sb.functions.invoke("mushaf-page", { body: { page: p } });
    if (error) throw new Error("دریافت صفحه قرآن از سرور انجام نشد. تنظیمات منبع مصحف را بررسی کنید.");
    const result = data as MushafPageResponse;
    if (!result || result.page !== p || !Array.isArray(result.lines) || result.lines.length !== 15 || !Array.isArray(result.basmala)) {
      throw new Error("پاسخ منبع قرآن معتبر نیست.");
    }
    return {
      page: p,
      lines: result.lines,
      basmala: result.basmala,
      provenance: result.provenance ?? QPC_PROVENANCE,
    };
  },
};

/** Active source. Enable qf-edge only after the Edge Function and server credentials are configured. */
export function getMushafSource(): MushafSource {
  if (import.meta.env["VITE_MUSHAF_SOURCE"] === "qf-edge") return quranFoundationEdgeSource;
  return prototypeSource;
}

/** Text-free fallback used until the live server source is enabled. */
export const prototypeSource: MushafSource = {
  id: "qpc-hafs-prototype",
  demo: true,
  name: "نمونه نمایشی مصحف ۱۵ سطری",
  attribution: demoSource.attribution,
  async getPage(page, signal) {
    return demoSource.getPage(page, signal);
  },
};
