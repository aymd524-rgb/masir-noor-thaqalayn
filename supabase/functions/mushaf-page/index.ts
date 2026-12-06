import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2.119.0";
import { SURAH_AYAH_COUNTS } from "../_shared/surah-ayah-counts.ts";
import { resolveMushafPageLineCount } from "../_shared/mushaf-layout.ts";

const DEFAULT_ORIGINS = [
  "https://masir-noor-learning-circle.lovable.app",
  "https://id-preview--f794696a-cf60-41b1-a465-3e7e05afefe4.lovable.app",
  "http://localhost:5173",
  "http://localhost:3000",
];
const originList = (Deno.env.get("MUSHAF_ALLOWED_ORIGINS") ?? DEFAULT_ORIGINS.join(","))
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);
const rateLimits = new Map<string, { startedAt: number; count: number }>();
const MAX_RATE_LIMIT_KEYS = 4096;
const RATE_LIMIT_WINDOW_MS = 60_000;
let lastRateLimitSweep = 0;
const pageCache = new Map<number, { expiresAt: number; data: unknown }>();
const SYNC_KEY = "quran_core:1;mushafs:5";
const TABLE = "qf_content_sync_records";
function getSupabaseServerKey(): string | null {
  const legacy = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (legacy) return legacy;
  try {
    const keys = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") ?? "{}");
    return typeof keys.default === "string" ? keys.default : null;
  } catch {
    return null;
  }
}

const STATE_TABLE = "qf_content_sync_state";

type DisplayWord = { text: string; kind: "word" | "end"; surah: number; ayah: number };
type DisplayLine = { kind: "ayah"; words: DisplayWord[] } | { kind: "surah-header"; surah: number } | { kind: "basmala" } | { kind: "empty" };

const json = (body: unknown, status: number, headers: HeadersInit = {}) => {
  const responseHeaders = new Headers(headers);
  responseHeaders.set("content-type", "application/json; charset=utf-8");
  return new Response(JSON.stringify(body), { status, headers: responseHeaders });
};

function cors(origin: string | null): Headers {
  const headers = new Headers({
    "access-control-allow-headers": "authorization, x-client-info, apikey, content-type",
    "access-control-allow-methods": "POST, OPTIONS",
    vary: "Origin",
  });
  if (origin && originList.includes(origin)) headers.set("access-control-allow-origin", origin);
  return headers;
}

function checkRateLimit(ip: string): boolean {
  const now = Date.now();

  // Bound memory use when requests arrive with many distinct (or spoofed) IP keys.
  // Expired entries are swept periodically; the map is capped even between sweeps.
  if (now - lastRateLimitSweep >= RATE_LIMIT_WINDOW_MS) {
    for (const [key, entry] of rateLimits) {
      if (now - entry.startedAt >= RATE_LIMIT_WINDOW_MS) rateLimits.delete(key);
    }
    lastRateLimitSweep = now;
  }
  if (!rateLimits.has(ip) && rateLimits.size >= MAX_RATE_LIMIT_KEYS) {
    const oldestKey = rateLimits.keys().next().value;
    if (oldestKey !== undefined) rateLimits.delete(oldestKey);
  }

  const current = rateLimits.get(ip);
  if (!current || now - current.startedAt >= RATE_LIMIT_WINDOW_MS) {
    rateLimits.set(ip, { startedAt: now, count: 1 });
    return true;
  }
  current.count += 1;
  return current.count <= 40;
}

function orderByPosition(a: any, b: any) {
  return Number(a.record_data.position_in_page ?? 0) - Number(b.record_data.position_in_page ?? 0)
    || Number(a.record_data.position_in_line ?? 0) - Number(b.record_data.position_in_line ?? 0);
}

async function getReaderPage(sb: any, page: number) {
  const { data: state, error: stateError } = await sb.from(STATE_TABLE)
    .select("last_synced_at")
    .eq("sync_key", SYNC_KEY)
    .maybeSingle();
  if (stateError) throw new Error("Could not read content-sync status");
  const lastSynced = state?.last_synced_at ? Date.parse(state.last_synced_at) : 0;
  if (!lastSynced || Date.now() - lastSynced > 7 * 24 * 60 * 60 * 1000) {
    throw new Error("Quran content sync is missing or overdue");
  }

  const { data: mushafRecord, error: mushafError } = await sb.from(TABLE)
    .select("record_data")
    .eq("resource_group", "mushafs")
    .eq("resource_id", 5)
    .eq("record_type", "mushaf")
    .eq("record_key", "5")
    .maybeSingle();
  if (mushafError || !mushafRecord) throw new Error("Mushaf metadata is missing");
  const linesPerPage = Number(mushafRecord.record_data.lines_per_page);
  if (linesPerPage !== 15) {
    throw new Error("Mushaf metadata does not describe the required 15-line edition");
  }

  const { data: pageRecord, error: pageError } = await sb.from(TABLE)
    .select("record_data")
    .eq("resource_group", "mushafs")
    .eq("resource_id", 5)
    .eq("record_type", "mushaf_page")
    .eq("record_data->>mushaf_id", "5")
    .eq("record_data->>page_number", String(page))
    .maybeSingle();
  if (pageError || !pageRecord) throw new Error("Mushaf page is not present in the synced layout");

  const { data: wordRows, error: wordsError } = await sb.from(TABLE)
    .select("record_key,record_data")
    .eq("resource_group", "mushafs")
    .eq("resource_id", 5)
    .eq("record_type", "mushaf_word")
    .eq("record_data->>mushaf_id", "5")
    .eq("record_data->>page_number", String(page));
  if (wordsError || !wordRows?.length) throw new Error("No positioned words found for this Mushaf page");
  wordRows.sort(orderByPosition);

  const verseIds = [...new Set(wordRows.map((row: any) => String(row.record_data.verse_id)).filter((id: string) => id !== "undefined" && id !== "null"))];
  if (!verseIds.length) throw new Error("Mushaf words have no verse references");
  const { data: verseRows, error: versesError } = await sb.from(TABLE)
    .select("record_key,record_data")
    .eq("resource_group", "quran_core")
    .eq("resource_id", 1)
    .eq("record_type", "verse")
    .in("record_key", verseIds);
  if (versesError || !verseRows?.length) throw new Error("Quran core verse references are missing");
  const verseKeyById = new Map<string, string>(verseRows.map((row: any) => [String(row.record_key), String(row.record_data.verse_key)]));

  const maxWordLine = Math.max(...wordRows.map((row: any) => Number(row.record_data.line_number)));
  // Opening pages use the short 8-line frame only when the synced word positions
  // confirm it. All other pages retain the edition's required 15-line layout.
  const lineCount = resolveMushafPageLineCount(page, maxWordLine, linesPerPage);
  const slots: (DisplayLine | null)[] = Array.from({ length: lineCount }, () => null);
  for (const row of wordRows) {
    const data = row.record_data;
    const verseKey = verseKeyById.get(String(data.verse_id));
    if (!verseKey) continue;
    const [surah = 0, ayah = 0] = verseKey.split(":").map(Number);
    const line = Number(data.line_number);
    const text = typeof data.text === "string" ? data.text : "";
    if (!surah || !ayah || !Number.isInteger(line) || line < 1 || line > lineCount || !text) {
      throw new Error("Invalid positioned word in synced Mushaf data");
    }
    const index = line - 1;
    const word: DisplayWord = {
      text,
      kind: data.char_type_name === "end" ? "end" : "word",
      surah,
      ayah,
    };
    if (slots[index]?.kind === "ayah") (slots[index] as Extract<DisplayLine, { kind: "ayah" }>).words.push(word);
    else slots[index] = { kind: "ayah", words: [word] };
  }

  const placeHeader = (surah: number, firstLine: number) => {
    const needsBasmala = surah !== 1 && surah !== 9;
    const basmalaIndex = firstLine - 2;
    const headerIndex = needsBasmala ? firstLine - 3 : firstLine - 2;
    if (needsBasmala && basmalaIndex >= 0 && !slots[basmalaIndex]) slots[basmalaIndex] = { kind: "basmala" };
    if (headerIndex >= 0 && !slots[headerIndex]) slots[headerIndex] = { kind: "surah-header", surah };
  };

  const firstVerses = new Map<string, { surah: number; firstLine: number }>();
  for (const row of wordRows) {
    const data = row.record_data;
    const verseKey = verseKeyById.get(String(data.verse_id));
    if (!verseKey || !verseKey.endsWith(":1")) continue;
    const [surah = 0] = verseKey.split(":").map(Number);
    const line = Number(data.line_number);
    if (!Number.isInteger(line) || line < 1 || line > 15) continue;
    const current = firstVerses.get(verseKey);
    if (!current || line < current.firstLine) firstVerses.set(verseKey, { surah, firstLine: line });
  }
  for (const item of firstVerses.values()) placeHeader(item.surah, item.firstLine);
  // Al-Fatihah's heading occupies the first line of the decorated opening page;
  // its basmala is already part of ayah 1 and must not be added separately.
  if (page === 1 && !slots[0]) slots[0] = { kind: "surah-header", surah: 1 };

  const lastRow = wordRows.at(-1)?.record_data;
  const lastVerseKey = lastRow ? verseKeyById.get(String(lastRow.verse_id)) : undefined;
  if (lastVerseKey) {
    const [surah = 0, ayah = 0] = lastVerseKey.split(":").map(Number);
    const count = SURAH_AYAH_COUNTS[surah - 1] ?? 0;
    if (ayah === count && surah < 114) {
      let lastUsed = -1;
      slots.forEach((slot, index) => { if (slot) lastUsed = index; });
      const free = lineCount - 1 - lastUsed;
      if (free > 0 && free <= 2) {
        const nextSurah = surah + 1;
        slots[lastUsed + 1] = { kind: "surah-header", surah: nextSurah };
        if (free > 1 && nextSurah !== 9) slots[lastUsed + 2] = { kind: "basmala" };
      }
    }
  }

  const { data: fatihaVerse, error: fatihaError } = await sb.from(TABLE)
    .select("record_key")
    .eq("resource_group", "quran_core")
    .eq("resource_id", 1)
    .eq("record_type", "verse")
    .eq("record_data->>verse_key", "1:1")
    .maybeSingle();
  if (fatihaError || !fatihaVerse) throw new Error("Basmala verse reference is missing");
  const { data: basmalaRows, error: basmalaError } = await sb.from(TABLE)
    .select("record_data")
    .eq("resource_group", "mushafs")
    .eq("resource_id", 5)
    .eq("record_type", "mushaf_word")
    .eq("record_data->>mushaf_id", "5")
    .eq("record_data->>verse_id", String(fatihaVerse.record_key));
  if (basmalaError || !basmalaRows?.length) throw new Error("Basmala words are missing from synced Mushaf data");
  basmalaRows.sort(orderByPosition);
  const basmala = basmalaRows
    .filter((row: any) => row.record_data.char_type_name === "word")
    .map((row: any) => row.record_data.text)
    .filter((text: unknown): text is string => typeof text === "string" && text.length > 0);

  // The frontend contract always carries 15 slots. Opening-page data may use
  // only 8 positioned slots, so pad the response while preserving those slots;
  // the opening-page renderer trims trailing empties for its decorated frame.
  const responseSlots: DisplayLine[] = slots.map((slot) => slot ?? { kind: "empty" });
  while (responseSlots.length < 15) responseSlots.push({ kind: "empty" });

  return {
    page,
    lines: responseSlots,
    basmala,
    provenance: {
      label: "مصحف عثمانی حفص KFGQPC — محتوای همگام‌شده",
      attribution: "متن، صفحه‌بندی و شماره سطرها: Quran Foundation Content Sync، مصحف KFGQPC Hafs (شناسه ۵). فهرست‌ها: Tanzil.net (CC BY 3.0)",
    },
  };
}

Deno.serve(async (req: Request) => {
  const origin = req.headers.get("origin");
  const headers = cors(origin);
  if (req.method === "OPTIONS") return new Response("ok", { headers });
  if (origin && !originList.includes(origin)) return json({ error: "Origin not allowed" }, 403, headers);
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405, headers);

  const ip = req.headers.get("cf-connecting-ip") ?? req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
  if (!checkRateLimit(ip)) return json({ error: "Too many requests; try again shortly." }, 429, headers);

  let page: number;
  try {
    const body = await req.json();
    page = Number(body?.page);
  } catch {
    return json({ error: "A page number is required." }, 400, headers);
  }
  if (!Number.isInteger(page) || page < 1 || page > 604) return json({ error: "Page must be between 1 and 604." }, 400, headers);

  const cached = pageCache.get(page);
  if (cached && cached.expiresAt > Date.now()) return json(cached.data, 200, headers);

  const url = Deno.env.get("SUPABASE_URL");
  const serviceKey = getSupabaseServerKey();
  if (!url || !serviceKey) return json({ error: "Reader server is not configured." }, 503, headers);
  try {
    const sb = createClient<any>(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
    const data = await getReaderPage(sb, page);
    pageCache.set(page, { expiresAt: Date.now() + 10 * 60 * 1000, data });
    return json(data, 200, headers);
  } catch {
    return json({ error: "The synced Quran page is unavailable. Please check the content-sync schedule." }, 503, headers);
  }
});
