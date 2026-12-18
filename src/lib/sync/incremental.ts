import type { SupabaseClient } from "@supabase/supabase-js";

import { log } from "@/lib/log";
import * as gov24 from "@/lib/sources/gov24";
import { timestamp, type PolicyInsert } from "@/lib/sources/types";

const LOOKBACK_HOURS = 24;

const MAX_LISTED = 2000;

const MAX_UPSERT = 1000;

const UPSERT_CHUNK = 100;

const KST_OFFSET_MS = 9 * 60 * 60 * 1000;

type Raw = Record<string, unknown>;

export type IncrementalResult = {
  listed: number;
  changed: number;
  upserted: number;
  missingCond: number;
  skipped: string | null;
};

function sinceValue(): string {
  const d = new Date(Date.now() + KST_OFFSET_MS - LOOKBACK_HOURS * 60 * 60 * 1000);
  return d.toISOString().slice(0, 19).replace(/\D/g, "");
}

function sameInstant(a: string | null, b: string | null): boolean {
  if (a === null || b === null) return a === b;
  return Date.parse(a) === Date.parse(b);
}

async function storedUpdatedAt(db: SupabaseClient, ids: string[]): Promise<Map<string, string | null>> {
  const out = new Map<string, string | null>();
  for (let i = 0; i < ids.length; i += 200) {
    const { data, error } = await db
      .from("policies")
      .select("external_id, source_updated_at")
      .eq("source", "gov24")
      .in("external_id", ids.slice(i, i + 200));
    if (error) throw new Error(`기존 정책 조회 실패: ${error.message}`);
    for (const r of data ?? []) out.set(r.external_id as string, r.source_updated_at as string | null);
  }
  return out;
}

export async function syncGov24Changes(db: SupabaseClient): Promise<IncrementalResult> {
  const result: IncrementalResult = { listed: 0, changed: 0, upserted: 0, missingCond: 0, skipped: null };
  const since = sinceValue();

  const byId = new Map<string, Raw>();
  for (const field of ["등록일시", "수정일시"] as const) {
    const { items, matchCount } = await gov24.fetchChangedList(field, since, MAX_LISTED);
    if (items === null) {
      result.skipped = `too_many:${field}:${matchCount}`;
      log.warn("sync.incremental_skipped", { source: "gov24", field, since, matchCount, max: MAX_LISTED });
      return result;
    }
    for (const svc of items) {
      const id = String(svc["서비스ID"] ?? "").trim();
      if (id) byId.set(id, svc);
    }
  }
  result.listed = byId.size;
  if (byId.size === 0) return result;

  const stored = await storedUpdatedAt(db, [...byId.keys()]);
  const fresh: Raw[] = [];
  const modified: Raw[] = [];
  for (const [id, svc] of byId) {
    if (!stored.has(id)) fresh.push(svc);
    else if (!sameInstant(stored.get(id) ?? null, timestamp(svc["수정일시"]))) modified.push(svc);
  }
  const targets = [...fresh, ...modified];
  result.changed = targets.length;
  if (targets.length === 0) return result;

  const conds = await gov24.fetchAllConditions();

  const fetchedAt = new Date().toISOString();
  const rows: (PolicyInsert & { fetched_at: string })[] = [];
  const batch = targets.slice(0, MAX_UPSERT);
  for (const svc of batch) {
    const id = String(svc["서비스ID"]).trim();
    const cond = conds.get(id) ?? null;
    if (!cond && stored.has(id)) {
      result.missingCond++;
      continue;
    }
    rows.push({ ...gov24.toPolicy({ svc, cond }), fetched_at: fetchedAt });
  }

  const valid = rows.filter((p) => p.external_id);
  for (let i = 0; i < valid.length; i += UPSERT_CHUNK) {
    const chunk = valid.slice(i, i + UPSERT_CHUNK);
    const { error, count } = await db
      .from("policies")
      .upsert(chunk, { onConflict: "source,external_id", count: "exact" });
    if (error) throw new Error(`증분 upsert 실패: ${error.message}`);
    result.upserted += count ?? chunk.length;
  }

  log.info("sync.incremental", {
    source: "gov24",
    since,
    ...result,
    fresh: fresh.length,
    deferred: targets.length - batch.length,
  });
  return result;
}
