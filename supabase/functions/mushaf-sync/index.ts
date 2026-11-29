import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2.119.0";

const RESOURCE_FILTER = "quran_core:1;mushafs:5";
const SYNC_KEY = RESOURCE_FILTER;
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
let cachedToken: string | null = null;
let tokenExpiresAt = 0;
let tokenPromise: Promise<string> | null = null;

function environment() {
  const env = Deno.env.get("QF_ENV");
  if (env !== "production" && env !== "prelive") throw new Error("QF_ENV must be production or prelive");
  return env === "production"
    ? { authBase: "https://oauth2.quran.foundation", contentBase: "https://apis.quran.foundation/content" }
    : { authBase: "https://prelive-oauth2.quran.foundation", contentBase: "https://apis-prelive.quran.foundation/content" };
}

async function getAccessToken(): Promise<string> {
  if (cachedToken && Date.now() < tokenExpiresAt - 30_000) return cachedToken;
  if (!tokenPromise) {
    tokenPromise = (async () => {
      const clientId = Deno.env.get("QF_CLIENT_ID");
      const clientSecret = Deno.env.get("QF_CLIENT_SECRET");
      if (!clientId || !clientSecret) throw new Error("Quran Foundation credentials missing");
      const { authBase } = environment();
      const response = await fetch(`${authBase}/oauth2/token`, {
        method: "POST",
        headers: {
          authorization: `Basic ${btoa(`${clientId}:${clientSecret}`)}`,
          "content-type": "application/x-www-form-urlencoded",
        },
        body: new URLSearchParams({
          grant_type: "client_credentials",
          scope: Deno.env.get("QF_SCOPE") ?? "content.sync.read",
        }),
      });
      if (!response.ok) throw new Error(`Quran Foundation token failed (${response.status})`);
      const result = await response.json();
      if (typeof result.access_token !== "string" || typeof result.expires_in !== "number") {
        throw new Error("Invalid Quran Foundation token response");
      }
      const tokenValue = result.access_token as string;
      cachedToken = tokenValue;
      tokenExpiresAt = Date.now() + result.expires_in * 1000;
      return tokenValue;
    })().finally(() => { tokenPromise = null; });
  }
  return await tokenPromise!;
}

function trustedContentUrl(value: string, contentBase: string): string {
  const base = new URL(contentBase);
  const candidate = value.startsWith("https://") || value.startsWith("http://")
    ? new URL(value)
    : new URL(`${contentBase}${value.startsWith("/") ? "" : "/"}${value}`);
  // Do not send OAuth credentials or client identifiers to hosts/paths
  // supplied by upstream pagination or snapshot metadata.
  if (candidate.protocol !== "https:" || candidate.origin !== base.origin
    || !candidate.pathname.startsWith(`${base.pathname}/`)) {
    throw new Error("Quran Foundation returned an untrusted content URL");
  }
  return candidate.toString();
}

async function qfFetch(url: string): Promise<any> {
  const { contentBase } = environment();
  url = trustedContentUrl(url, contentBase);
  const clientId = Deno.env.get("QF_CLIENT_ID");
  if (!clientId) throw new Error("QF_CLIENT_ID missing");
  let token = await getAccessToken();
  let response = await fetch(url, { headers: { "x-auth-token": token, "x-client-id": clientId } });
  if (response.status === 401) {
    cachedToken = null;
    tokenExpiresAt = 0;
    token = await getAccessToken();
    response = await fetch(url, { headers: { "x-auth-token": token, "x-client-id": clientId } });
  }
  if (!response.ok) throw new Error(`Quran Foundation request failed (${response.status})`);
  return await response.json();
}

function recordRow(group: string, resourceId: number, record: any) {
  const validRecord = record !== null && typeof record === "object" && !Array.isArray(record);
  const validType = validRecord && typeof record.record_type === "string" && record.record_type.trim().length > 0;
  const validId = validRecord && (
    (typeof record.id === "string" && record.id.trim().length > 0)
    || (typeof record.id === "number" && Number.isSafeInteger(record.id))
  );
  if (!validRecord || !validType || !validId) {
    throw new Error("Content Sync snapshot contains an invalid record");
  }
  return {
    resource_group: group,
    resource_id: resourceId,
    record_type: record.record_type.trim(),
    record_key: String(record.id),
    record_data: record,
    updated_at: new Date().toISOString(),
  };
}

async function renewSyncLease(sb: any, lockId: string) {
  const { data, error } = await sb.rpc("qf_renew_content_sync_lease", {
    p_sync_key: SYNC_KEY, p_lock_id: lockId,
  });
  if (error || data !== true) throw new Error("Content Sync lease lost");
}

async function writeStageRows(sb: any, rows: any[], syncRunId: string, lockId: string) {
  const batchSize = 400;
  for (let i = 0; i < rows.length; i += batchSize) {
    await renewSyncLease(sb, lockId);
    const chunk = rows.slice(i, i + batchSize).map((row) => ({ ...row, sync_run_id: syncRunId }));
    const { error } = await sb.from("qf_content_sync_stage").upsert(chunk, {
      onConflict: "sync_run_id,resource_group,resource_id,record_type,record_key",
    });
    if (error) throw new Error("Could not stage Quran snapshot");
  }
}

async function replaceSnapshot(sb: any, url: string, group: string, resourceId: number, syncRunId: string, lockId: string): Promise<number> {
  const snapshot = await qfFetch(url);
  if (!Array.isArray(snapshot.records) || snapshot.records.length === 0) throw new Error("Content Sync snapshot has no records");
  if (!Number.isSafeInteger(snapshot.sync_sequence) || snapshot.sync_sequence < 0) {
    throw new Error("Content Sync snapshot has an invalid sequence watermark");
  }
  const rows = snapshot.records.map((record: any) => recordRow(group, resourceId, record));
  await writeStageRows(sb, rows, syncRunId, lockId);
  await renewSyncLease(sb, lockId);
  const { data, error } = await sb.rpc("qf_activate_content_sync_snapshot", {
    p_sync_key: SYNC_KEY, p_lock_id: lockId, p_sync_run_id: syncRunId,
    p_resource_group: group, p_resource_id: resourceId,
    p_snapshot_sequence: snapshot.sync_sequence,
  });
  if (error || data !== true) throw new Error("Could not atomically activate Quran snapshot");
  return snapshot.sync_sequence as number;
}

async function syncResource(sb: any, lockId: string, syncRunId: string) {
  const { contentBase } = environment();
  const { data: state, error: stateError } = await sb.from(STATE_TABLE)
    .select("sync_token,last_synced_at,sync_sequence")
    .eq("sync_key", SYNC_KEY)
    .maybeSingle();
  if (stateError) throw new Error(`Could not read sync state: ${stateError.message}`);
  const bootstrap = !state?.sync_token;
  let nextUrl: string;
  if (bootstrap) {
    const url = new URL(`${contentBase}/api/v4/resources/sync`);
    url.searchParams.set("bootstrap", "true");
    url.searchParams.set("resources", RESOURCE_FILTER);
    url.searchParams.set("per_page", "100");
    nextUrl = url.toString();
  } else {
    const url = new URL(`${contentBase}/api/v4/resources/sync`);
    url.searchParams.set("sync_token", state.sync_token);
    url.searchParams.set("resources", RESOURCE_FILTER);
    url.searchParams.set("per_page", "100");
    nextUrl = url.toString();
  }

  let finalSyncToken: string | null = null;
  let syncSequence: number | null = null;
  // Persisted per-resource snapshot watermarks survive across sync runs. Snapshots can
  // be ahead of this run's sync_until_sequence, so later runs must also skip covered changes.
  const { data: watermarkRows, error: watermarkError } = await sb.from("qf_content_sync_resource_state")
    .select("resource_group,resource_id,snapshot_sequence");
  if (watermarkError) throw new Error("Could not read Content Sync resource watermarks");
  const snapshotWatermarks = new Map<string, number>();
  for (const row of watermarkRows ?? []) {
    if (Number.isSafeInteger(row.snapshot_sequence) && row.snapshot_sequence >= 0) {
      snapshotWatermarks.set(`${row.resource_group}:${Number(row.resource_id)}`, Number(row.snapshot_sequence));
    }
  }
  let applied = 0;
  let refreshed = 0;
  for (let pageCount = 0; pageCount < 100; pageCount += 1) {
    await renewSyncLease(sb, lockId);
    const payload = await qfFetch(nextUrl);
    const sync = payload.sync ?? payload;
    const mutations = Array.isArray(sync.mutations) ? sync.mutations : [];
    for (const mutation of mutations) {
      await renewSyncLease(sb, lockId);
      const group = String(mutation.resource_group ?? "");
      const resourceId = Number(mutation.resource_id);
      const resourceKey = `${group}:${resourceId}`;
      const type = String(mutation.type ?? "");
      const expectedResource = (group === "quran_core" && resourceId === 1)
        || (group === "mushafs" && resourceId === 5);
      if (!expectedResource) throw new Error("Content Sync returned an unexpected resource");
      const supportedTypes = new Set([
        "RESOURCE_CREATE", "RESOURCE_INVALIDATE", "RESOURCE_DELETE", "RESOURCE_UPDATE",
        "ROW_CREATE", "ROW_UPDATE", "ROW_DELETE",
      ]);
      if (!supportedTypes.has(type)) throw new Error("Content Sync returned an unsupported mutation type");

      if (type === "RESOURCE_UPDATE") {
        refreshed += 1;
        continue;
      }

      if (type === "RESOURCE_CREATE" || type === "RESOURCE_INVALIDATE") {
        const snapshotPath = mutation.snapshot_url ?? `/api/v4/resources/snapshots/${group}/${resourceId}`;
        const snapshotUrl = trustedContentUrl(snapshotPath, contentBase);
        const snapshotSequence = await replaceSnapshot(sb, snapshotUrl, group, resourceId, syncRunId, lockId);
        snapshotWatermarks.set(resourceKey, snapshotSequence);
        refreshed += 1;
        applied += 1;
        continue;
      }
      // Skip mutations already represented in the persisted snapshot, including on later runs.
      const snapshotSequence = snapshotWatermarks.get(resourceKey);
      if (snapshotSequence !== undefined) {
        const mutationSequence = mutation.sequence;
        if (!Number.isSafeInteger(mutationSequence) || mutationSequence < 0) {
          throw new Error("Content Sync mutation has an invalid sequence");
        }
        if (mutationSequence <= snapshotSequence) continue;
      }

      if (type === "RESOURCE_DELETE" || type === "ROW_CREATE" || type === "ROW_UPDATE" || type === "ROW_DELETE") {
        const data = mutation.data ?? null;
        const recordType = mutation.record_type ?? data?.record_type ?? null;
        const recordKey = mutation.record_key ?? data?.id ?? null;
        if ((type === "ROW_CREATE" || type === "ROW_UPDATE") && (!data || !recordType || recordKey === null || recordKey === undefined)) {
          throw new Error("Invalid Content Sync row mutation");
        }
        const { error } = await sb.rpc("qf_apply_content_sync_mutation", {
          p_sync_key: SYNC_KEY,
          p_lock_id: lockId,
          p_resource_group: group,
          p_resource_id: resourceId,
          p_mutation_type: type,
          p_record_type: recordType === null ? null : String(recordType),
          p_record_key: recordKey === null ? null : String(recordKey),
          p_record_data: data,
        });
        if (error) throw new Error("Could not apply fenced Content Sync mutation");
        if (type === "RESOURCE_DELETE") snapshotWatermarks.delete(resourceKey);
        applied += 1;
      }
    }

    finalSyncToken = sync.next_sync_token ?? payload.next_sync_token ?? finalSyncToken;
    syncSequence = Number(sync.sync_until_sequence ?? payload.sync_until_sequence ?? syncSequence);
    const hasMore = Boolean(sync.has_more ?? payload.has_more);
    const nextPage = sync.next_page_url ?? payload.next_page_url;
    if (!hasMore) break;
    if (typeof nextPage !== "string" || !nextPage) throw new Error("Content Sync says more pages remain but supplied no cursor");
    nextUrl = trustedContentUrl(nextPage, contentBase);
    if (pageCount === 99) throw new Error("Content Sync pagination exceeded safety limit");
  }

  if (!finalSyncToken) throw new Error("Content Sync did not return a final sync token");
  const { data: checkpointSaved, error: saveError } = await sb.rpc("qf_save_content_sync_checkpoint", {
    p_sync_key: SYNC_KEY,
    p_lock_id: lockId,
    p_sync_token: finalSyncToken,
    p_sync_sequence: Number.isFinite(syncSequence) ? syncSequence : null,
    p_synced_at: new Date().toISOString(),
  });
  if (saveError || checkpointSaved !== true) throw new Error("Could not save fenced Content Sync checkpoint");
  return { bootstrap, applied, refreshed };
}

Deno.serve(async (req: Request) => {
  if (req.method !== "POST") return new Response("Method not allowed", { status: 405 });
  const secret = Deno.env.get("MUSHAF_SYNC_SECRET");
  if (!secret) return new Response("Sync secret is not configured", { status: 503 });
  if (req.headers.get("authorization") !== `Bearer ${secret}`) return new Response("Unauthorized", { status: 401 });

  const url = Deno.env.get("SUPABASE_URL");
  const serviceKey = getSupabaseServerKey();
  if (!url || !serviceKey) return new Response("Supabase server configuration is missing", { status: 503 });
  try {
    const sb = createClient<any>(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
    const lockId = crypto.randomUUID();
    const syncRunId = crypto.randomUUID();
    const { data: acquired, error: lockError } = await sb.rpc("qf_acquire_content_sync_lease", {
      p_sync_key: SYNC_KEY, p_lock_id: lockId,
    });
    if (lockError || acquired !== true) return new Response("Content Sync is already running", { status: 409 });
    try {
      // A prior invocation may have been terminated before its finally block ran.
      // The database lease guarantees no other active sync owns this staging table.
      const { error: abandonedStageError } = await sb.from("qf_content_sync_stage")
        .delete().neq("sync_run_id", syncRunId);
      if (abandonedStageError) throw new Error("Could not clear abandoned snapshot staging rows");

      const result = await syncResource(sb, lockId, syncRunId);
      return new Response(JSON.stringify({ ok: true, ...result, syncedAt: new Date().toISOString() }), {
        headers: { "content-type": "application/json; charset=utf-8" },
      });
    } finally {
      const { error: cleanupError } = await sb.from("qf_content_sync_stage")
        .delete().eq("sync_run_id", syncRunId);
      if (cleanupError) {
        const errorCode = typeof cleanupError.code === "string" ? cleanupError.code : "unknown";
        console.warn("[mushaf-sync] staging cleanup failed", { errorCode });
      }
      const { data: released, error: releaseError } = await sb.rpc(
        "qf_release_content_sync_lease",
        { p_sync_key: SYNC_KEY, p_lock_id: lockId },
      );
      if (releaseError || released !== true) {
        const errorCode = typeof releaseError?.code === "string" ? releaseError.code : "lease_not_released";
        console.warn("[mushaf-sync] lease release failed", { errorCode });
      }
    }
  } catch (error) {
    // Log only a safe error category. Never log credentials, tokens, raw upstream bodies,
    // database messages, or synced Quran content.
    const errorType = error instanceof Error ? error.name : "UnknownError";
    console.error("[mushaf-sync] sync failed", { errorType });
    return new Response(JSON.stringify({ ok: false, error: "Quran content sync failed. Check server configuration and sync logs." }), {
      status: 502,
      headers: { "content-type": "application/json; charset=utf-8" },
    });
  }
});
