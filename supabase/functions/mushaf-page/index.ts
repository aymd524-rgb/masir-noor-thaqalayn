import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { SURAHS } from "../../../src/lib/mushaf/tanzil-metadata.ts";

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
const pageCache = new Map<number, { expiresAt: number; data: unknown }>();
let accessToken: string | null = null;
let tokenExpiresAt = 0;
let tokenPromise: Promise<string> | null = null;

type DisplayWord = { text: string; kind: "word" | "end"; surah: number; ayah: number };
type DisplayLine = { kind: "ayah"; words: DisplayWord[] } | { kind: "surah-header"; surah: number } | { kind: "basmala" } | { kind: "empty" };
type QfWord = { char_type_name: string; text_qpc_hafs?: string; text_uthmani?: string; text?: string; line_number?: number; page_number?: number };
type QfVerse = { verse_key: string; words: QfWord[] };

const json = (body: unknown, status: number, headers: HeadersInit = {}) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", ...headers },
  });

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
  const current = rateLimits.get(ip);
  if (!current || now - current.startedAt >= 60_000) {
    rateLimits.set(ip, { startedAt: now, count: 1 });
    return true;
  }
  current.count += 1;
  return current.count <= 40;
}

function getEnvironment() {
  const env = Deno.env.get("QF_ENV");
  if (env !== "production" && env !== "prelive") throw new Error("QF_ENV must be production or prelive");
  return env === "production"
    ? { authBase: "https://oauth2.quran.foundation", apiBase: "https://apis.quran.foundation" }
    : { authBase: "https://prelive-oauth2.quran.foundation", apiBase: "https://apis-prelive.quran.foundation" };
}

async function requestToken(): Promise<string> {
  const clientId = Deno.env.get("QF_CLIENT_ID");
  const clientSecret = Deno.env.get("QF_CLIENT_SECRET");
  if (!clientId || !clientSecret) throw new Error("Quran Foundation server credentials are missing");
  const { authBase } = getEnvironment();
  const scope = Deno.env.get("QF_SCOPE") ?? "content.quran.read";
  const response = await fetch(`${authBase}/oauth2/token`, {
    method: "POST",
    headers: {
      authorization: `Basic ${btoa(`${clientId}:${clientSecret}`)}`,
      "content-type": "application/x-www-form-urlencoded",
    },
    body: new URLSearchParams({ grant_type: "client_credentials", scope }),
  });
  if (!response.ok) throw new Error(`Quran Foundation token request failed (${response.status})`);
  const token = await response.json();
  if (typeof token.access_token !== "string" || typeof token.expires_in !== "number") {
    throw new Error("Quran Foundation returned an invalid token response");
  }
  accessToken = token.access_token;
  tokenExpiresAt = Date.now() + token.expires_in * 1000;
  return accessToken;
}

async function getToken(): Promise<string> {
  if (accessToken && Date.now() < tokenExpiresAt - 30_000) return accessToken;
  if (!tokenPromise) tokenPromise = requestToken().finally(() => { tokenPromise = null; });
  return await tokenPromise;
}

async function qfJson(path: string): Promise<any> {
  const { apiBase } = getEnvironment();
  const clientId = Deno.env.get("QF_CLIENT_ID");
  if (!clientId) throw new Error("QF_CLIENT_ID is missing");
  let token = await getToken();
  let response = await fetch(`${apiBase}/content/api/v4${path}`, {
    headers: { "x-auth-token": token, "x-client-id": clientId },
  });
  if (response.status === 401) {
    accessToken = null;
    tokenExpiresAt = 0;
    token = await getToken();
    response = await fetch(`${apiBase}/content/api/v4${path}`, {
      headers: { "x-auth-token": token, "x-client-id": clientId },
    });
  }
  if (!response.ok) throw new Error(`Quran Foundation content request failed (${response.status})`);
  return await response.json();
}

function buildDisplayLines(verses: QfVerse[], page: number, basmala: string[]): DisplayLine[] {
  const slots: (DisplayLine | null)[] = Array.from({ length: 15 }, () => null);
  for (const verse of verses) {
    const [surah = 0, ayah = 0] = verse.verse_key.split(":").map(Number);
    if (!surah || !ayah || !Array.isArray(verse.words)) throw new Error("Invalid verse data from Quran Foundation");
    for (const word of verse.words) {
      if (word.page_number !== undefined && word.page_number !== page) continue;
      if (word.char_type_name !== "word" && word.char_type_name !== "end") continue;
      const line = Number(word.line_number);
      const text = word.text_qpc_hafs ?? word.text_uthmani ?? word.text ?? "";
      if (!Number.isInteger(line) || line < 1 || line > 15 || !text) throw new Error("Invalid positioned word from Quran Foundation");
      const index = line - 1;
      const item: DisplayWord = { text, kind: word.char_type_name === "end" ? "end" : "word", surah, ayah };
      if (slots[index]?.kind === "ayah") (slots[index] as Extract<DisplayLine, { kind: "ayah" }>).words.push(item);
      else slots[index] = { kind: "ayah", words: [item] };
    }
  }

  const placeHeader = (surah: number, firstLine: number) => {
    const needsBasmala = surah !== 1 && surah !== 9;
    const basmalaIndex = firstLine - 2;
    const headerIndex = needsBasmala ? firstLine - 3 : firstLine - 2;
    if (needsBasmala && basmalaIndex >= 0 && !slots[basmalaIndex]) slots[basmalaIndex] = { kind: "basmala" };
    if (headerIndex >= 0 && !slots[headerIndex]) slots[headerIndex] = { kind: "surah-header", surah };
  };

  for (const verse of verses) {
    if (!verse.verse_key.endsWith(":1")) continue;
    const [surah = 0] = verse.verse_key.split(":").map(Number);
    const lines = verse.words
      .filter((w) => w.page_number === undefined || w.page_number === page)
      .filter((w) => w.char_type_name === "word" || w.char_type_name === "end")
      .map((w) => Number(w.line_number))
      .filter((line) => Number.isInteger(line) && line >= 1 && line <= 15);
    if (lines.length) placeHeader(surah, Math.min(...lines));
  }

  const last = verses.at(-1);
  if (last) {
    const [surah = 0, ayah = 0] = last.verse_key.split(":").map(Number);
    const ayahCount = SURAHS[surah - 1]?.[1] ?? 0;
    if (ayah === ayahCount && surah < 114) {
      let lastUsed = -1;
      slots.forEach((slot, index) => { if (slot) lastUsed = index; });
      const free = 14 - lastUsed;
      if (free > 0 && free <= 2) {
        const nextSurah = surah + 1;
        slots[lastUsed + 1] = { kind: "surah-header", surah: nextSurah };
        if (free > 1 && nextSurah !== 9) slots[lastUsed + 2] = { kind: "basmala" };
      }
    }
  }
  // Basmala is sent separately and rendered from the source-provided words.
  return slots.map((slot) => slot ?? { kind: "empty" });
}

async function fetchPage(page: number) {
  const verses: QfVerse[] = [];
  let apiPage = 1;
  for (let requestCount = 0; requestCount < 5; requestCount += 1) {
    const query = new URLSearchParams({
      mushaf: "5",
      words: "true",
      word_fields: "text_qpc_hafs,line_number,page_number",
      per_page: "50",
      page: String(apiPage),
    });
    const result = await qfJson(`/verses/by_page/${page}?${query.toString()}`);
    if (!Array.isArray(result.verses)) throw new Error("Quran Foundation page response has no verses");
    verses.push(...result.verses);
    const next = result.pagination?.next_page;
    if (!next) break;
    apiPage = Number(next);
    if (!Number.isInteger(apiPage) || apiPage < 1) throw new Error("Invalid Quran Foundation pagination");
  }
  const basmalaResult = await qfJson("/verses/by_key/1:1?words=true&word_fields=text_qpc_hafs");
  const basmala = (basmalaResult.verse?.words ?? [])
    .filter((word: QfWord) => word.char_type_name === "word")
    .map((word: QfWord) => word.text_qpc_hafs)
    .filter((word: unknown): word is string => typeof word === "string" && word.length > 0);
  if (!verses.length || !basmala.length) throw new Error("Quran Foundation returned an empty page or basmala");
  return {
    page,
    lines: buildDisplayLines(verses, page, basmala),
    basmala,
    provenance: {
      label: "مصحف عثمانی حفص KFGQPC — دریافت زنده از Quran Foundation",
      attribution: "متن و شماره سطرها: Quran Foundation Content API، مصحف KFGQPC Hafs (شناسه ۵). فهرست‌ها: Tanzil.net (CC BY 3.0)",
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

  try {
    const data = await fetchPage(page);
    // Short in-memory cache only; no Quran text is written to a public file or persistent database.
    pageCache.set(page, { expiresAt: Date.now() + 30 * 60 * 1000, data });
    return json(data, 200, headers);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Mushaf source unavailable";
    const missingConfig = /missing|must be production|must be prelive/i.test(message);
    return json({ error: missingConfig ? "Quran Foundation server settings are not configured." : "Quran source is temporarily unavailable." }, missingConfig ? 503 : 502, headers);
  }
});
