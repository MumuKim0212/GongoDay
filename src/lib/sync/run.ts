import { errorMessage, log } from "@/lib/log";
import { createAdminClient } from "@/lib/supabase/admin";
import * as gov24 from "@/lib/sources/gov24";
import * as youth from "@/lib/sources/youth";
import type { PolicyInsert } from "@/lib/sources/types";

import { syncGov24Changes, type IncrementalResult } from "./incremental";

const PAGE_SIZE = 100;

const PAGES_PER_CALL = 50;

const PAGE_BUDGET_MS = 40_000;

const SOURCES = { youth, gov24 };
export type SourceName = keyof typeof SOURCES;

export type SyncTrigger = "cron" | "admin";

export function isSourceName(v: unknown): v is SourceName {
  return typeof v === "string" && v in SOURCES;
}

export type SyncResult = {
  source: string;
  fetched: number;
  upserted: number;
  joinMisses: number;
  nextPage: number;
  lastCompleted: number;
  totalPages: number;
  done: boolean;
  incremental: IncrementalResult | null;
  error: string | null;
};

export function syncRejected(source: string, error: string): SyncResult {
  return {
    source,
    fetched: 0,
    upserted: 0,
    joinMisses: 0,
    nextPage: 0,
    lastCompleted: 0,
    totalPages: 0,
    done: false,
    incremental: null,
    error,
  };
}

async function withRetry<T>(
  ctx: { source: string; page: number },
  fn: () => Promise<T>,
  tries = 4,
): Promise<T> {
  let last: unknown;
  for (let i = 0; i < tries; i++) {
    try {
      return await fn();
    } catch (e) {
      last = e;
      log.warn("sync.retry", { ...ctx, attempt: i + 1, tries, message: errorMessage(e) });
      if (i < tries - 1) await new Promise((r) => setTimeout(r, 400 * 2 ** i));
    }
  }
  throw last;
}

export async function runSync(source: SourceName, trigger: SyncTrigger): Promise<SyncResult> {
  const mod = SOURCES[source];
  const db = createAdminClient();
  const startedAt = Date.now();

  const { data: prev } = await db
    .from("sync_runs")
    .select("last_page, finished_at")
    .eq("source", source)
    .order("started_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  const { data: run, error: runError } = await db
    .from("sync_runs")
    .insert({ source, last_page: prev?.last_page ?? 0 })
    .select("id")
    .single();

  if (runError) log.error("sync.run_row_failed", { source, trigger, message: runError.message });

  let page = (prev?.last_page ?? 0) + 1;
  let lastCompleted = prev?.last_page ?? 0;
  let fetched = 0;
  let upserted = 0;
  let joinMisses = 0;
  let totalPages = 0;
  let done = false;
  let error: string | null = null;

  log.info("sync.start", { source, trigger, fromPage: page });

  let incremental: IncrementalResult | null = null;
  if (source === "gov24") {
    try {
      incremental = await syncGov24Changes(db);
      upserted += incremental.upserted;
    } catch (e) {
      log.error("sync.incremental_failed", { source, trigger, message: errorMessage(e) });
    }
  }

  try {
    for (let n = 0; n < PAGES_PER_CALL; n++) {
      if (n > 0 && Date.now() - startedAt > PAGE_BUDGET_MS) break;

      const res: { items: unknown[]; totalCount: number; joinMisses?: number } = await withRetry(
        { source, page },
        () => mod.fetchPage(page, PAGE_SIZE),
      );
      totalPages = Math.ceil(res.totalCount / PAGE_SIZE);
      joinMisses += res.joinMisses ?? 0;
      fetched += res.items.length;

      let saved = 0;
      if (res.items.length > 0) {
        const fetchedAt = new Date().toISOString();
        let rows = (res.items as unknown[])
          .map((it) => ({ ...(mod.toPolicy(it) as PolicyInsert), fetched_at: fetchedAt }))
          .filter((p) => p.external_id);

        const unjoined = (res.items as { svc?: Record<string, unknown>; cond?: unknown }[])
          .filter((it) => it.cond === null)
          .map((it) => String(it.svc?.["서비스ID"] ?? ""));
        if (unjoined.length > 0) {
          const { data: known, error: knownError } = await db
            .from("policies")
            .select("external_id")
            .eq("source", source)
            .in("external_id", unjoined);
          if (knownError) throw new Error(`기존 정책 조회 실패: ${knownError.message}`);
          const keep = new Set((known ?? []).map((r) => r.external_id as string));
          rows = rows.filter((p) => !keep.has(p.external_id));
        }

        if (rows.length > 0) {
          const { error: upsertError, count } = await db
            .from("policies")
            .upsert(rows, { onConflict: "source,external_id", count: "exact" });
          if (upsertError) throw new Error(`upsert 실패: ${upsertError.message}`);
          saved = count ?? rows.length;
          upserted += saved;
        }
      }

      lastCompleted = page;

      log.info("sync.page", { source, trigger, page, totalPages, fetched: res.items.length, upserted: saved });

      if (res.items.length < PAGE_SIZE || page >= totalPages) {
        done = true;
        break;
      }
      page++;
    }
  } catch (e) {
    error = errorMessage(e);
    log.error("sync.failed", { source, trigger, page, fetched, upserted, message: error });
  }

  const lastPage = done ? 0 : lastCompleted;

  if (run) {
    await db
      .from("sync_runs")
      .update({
        finished_at: new Date().toISOString(),
        last_page: lastPage,
        fetched_count: fetched,
        upserted_count: upserted,
        error,
      })
      .eq("id", run.id);
  }

  log.info("sync.done", {
    source,
    trigger,
    fetched,
    upserted,
    joinMisses,
    lastCompleted,
    totalPages,
    done,
    incrementalUpserted: incremental?.upserted ?? null,
    durationMs: Date.now() - startedAt,
    error,
  });

  return {
    source,
    fetched,
    upserted,
    joinMisses,
    nextPage: lastPage + 1,
    lastCompleted,
    totalPages,
    done,
    incremental,
    error,
  };
}
