import type { SupabaseClient } from "@supabase/supabase-js";

import { CATEGORIES, CATEGORY_LABELS } from "@/lib/sources/category";
import { lastFullSync } from "@/lib/sync/last-full";
import { SCORE_LABELS, scoreOf, type Score } from "@/lib/verdict/score";
import { CAPITAL_AREA_SIDOS, SIDO_NAMES } from "@/lib/sources/region";

export type Num = number | null;

const SOURCES = ["youth", "gov24"] as const;
export const SOURCE_LABELS: Record<string, string> = { youth: "온통청년", gov24: "정부24" };

const VERDICTS = [
  ["eligible", "해당"],
  ["unclear", "애매"],
  ["ineligible", "아님"],
] as const;

const DECIDERS = [
  ["code", "코드 게이트"],
  ["ai", "AI"],
] as const;

export type Slice = { label: string; count: Num };

export type FillRow = { label: string; count: Num; base: "all" | "youth" };

export type SyncStatus = {
  source: string;
  startedAt: string | null;
  finishedAt: string | null;
  lastPage: number | null;
  fetched: number;
  upserted: number;
  error: string | null;
  lastSuccessAt: string | null;
  lastFullAt: string | null;
  runCount: number;
};

export type UserCounts = {
  total: Num;
  anon: Num;
  identified: Num;
  anonProfiled: Num;
  identifiedProfiled: Num;
};

export type UsageSpan = {
  runs: Num;
  requested: Num;
  cached: Num;
  gateBlocked: Num;
  aiCalled: Num;
  aiFailed: Num;
  promptTokens: Num;
  outputTokens: Num;
  cacheErrors: Num;
  saveErrors: Num;
  p50Ms: Num;
  p95Ms: Num;
};

export type TopCaller = {
  emailMasked: string;
  runs: number;
  aiCalled: number;
  cached: number;
  totalTokens: number;
  lastAt: string | null;
};

export type Usage = {
  all: UsageSpan;
  week: UsageSpan;
  today: UsageSpan;
  topCallers: TopCaller[];
};

export type Scraps = {
  total: Num;
  users: Num;
  policies: Num;
  sampled: Num;
};

export type AdminStats = {
  dbMs: number;
  users: UserCounts;
  usage: Usage;
  scraps: Scraps;
  policies: { total: Num; youth: Num; gov24: Num; latestRegisteredAt: string | null };
  categories: Slice[];
  regions: Slice[];
  fill: FillRow[];
  verdicts: {
    total: Num;
    byVerdict: Slice[];
    byDecider: Slice[];
    ai: Num;
    quoteVerified: Num;
    quoted: Num;
    ineligibleNoBlockers: Num;
    scores: Slice[];
    scoreSample: Num;
    signatures: Num;
    latestAt: string | null;
  };
  sync: SyncStatus[];
};

export const PRICE_PER_1M = { input: 0, output: 0, checkedOn: "" };

export function envStatus(): Array<{ key: string; set: boolean; server: boolean }> {
  return [
    { key: "NEXT_PUBLIC_SUPABASE_URL", set: Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL), server: false },
    { key: "NEXT_PUBLIC_SUPABASE_ANON_KEY", set: Boolean(process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY), server: false },
    { key: "SUPABASE_SERVICE_ROLE_KEY", set: Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY), server: true },
    { key: "OPENAI_API_KEY", set: Boolean(process.env.OPENAI_API_KEY), server: true },
    { key: "YOUTH_API_KEY", set: Boolean(process.env.YOUTH_API_KEY), server: true },
    { key: "GOV24_API_KEY", set: Boolean(process.env.GOV24_API_KEY), server: true },
    { key: "CRON_SECRET", set: Boolean(process.env.CRON_SECRET), server: true },
    { key: "TELEGRAM_BOT_TOKEN", set: Boolean(process.env.TELEGRAM_BOT_TOKEN), server: true },
    { key: "TELEGRAM_BOT_USERNAME", set: Boolean(process.env.TELEGRAM_BOT_USERNAME), server: true },
    { key: "TELEGRAM_WEBHOOK_SECRET", set: Boolean(process.env.TELEGRAM_WEBHOOK_SECRET), server: true },
  ];
}

export async function fetchAdminStats(db: SupabaseClient): Promise<AdminStats> {
  const started = performance.now();

  const [policies, categories, regions, fill, verdicts, sync] = await Promise.all([
    policyCounts(db),
    categoryCounts(db),
    regionCounts(db),
    fillCounts(db),
    verdictCounts(db),
    syncStatus(db),
  ]);

  const [users, usage, scraps] = await Promise.all([userCounts(db), usageStats(db), scrapCounts(db)]);

  return {
    dbMs: Math.round(performance.now() - started),
    users,
    usage,
    scraps,
    policies,
    categories,
    regions,
    fill,
    verdicts,
    sync,
  };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type CountQuery = any;

async function n(q: CountQuery): Promise<Num> {
  const { count, error } = await q;
  return error ? null : (count ?? 0);
}

function head(db: SupabaseClient, table: string): CountQuery {
  return db.from(table).select("id", { count: "exact", head: true });
}

async function latest(db: SupabaseClient, table: string, column: string): Promise<string | null> {
  const { data } = await db
    .from(table)
    .select(column)
    .not(column, "is", null)
    .order(column, { ascending: false })
    .limit(1)
    .maybeSingle();

  return (data as Record<string, string> | null)?.[column] ?? null;
}

async function userCounts(db: SupabaseClient): Promise<UserCounts> {
  const { data, error } = await db.rpc("admin_user_counts").maybeSingle();

  if (error || !data) {
    return { total: null, anon: null, identified: null, anonProfiled: null, identifiedProfiled: null };
  }

  const r = data as Record<string, number>;
  return {
    total: r.total ?? null,
    anon: r.anon ?? null,
    identified: r.identified ?? null,
    anonProfiled: r.anon_profiled ?? null,
    identifiedProfiled: r.identified_profiled ?? null,
  };
}

const EMPTY_SPAN: UsageSpan = {
  runs: null,
  requested: null,
  cached: null,
  gateBlocked: null,
  aiCalled: null,
  aiFailed: null,
  promptTokens: null,
  outputTokens: null,
  cacheErrors: null,
  saveErrors: null,
  p50Ms: null,
  p95Ms: null,
};

async function usageStats(db: SupabaseClient): Promise<Usage> {
  const [spans, callers] = await Promise.all([
    db.rpc("admin_usage_stats"),
    db.rpc("admin_top_callers", { limit_n: 10 }),
  ]);

  const bySpan = new Map<string, UsageSpan>();
  if (!spans.error) {
    for (const row of (spans.data ?? []) as Record<string, number | string>[]) {
      bySpan.set(String(row.span), {
        runs: Number(row.runs),
        requested: Number(row.requested),
        cached: Number(row.cached),
        gateBlocked: Number(row.gate_blocked),
        aiCalled: Number(row.ai_called),
        aiFailed: Number(row.ai_failed),
        promptTokens: Number(row.prompt_tokens),
        outputTokens: Number(row.output_tokens),
        cacheErrors: Number(row.cache_errors),
        saveErrors: Number(row.save_errors),
        p50Ms: Number(row.p50_ms),
        p95Ms: Number(row.p95_ms),
      });
    }
  }

  const topCallers = callers.error
    ? []
    : ((callers.data ?? []) as Record<string, string | number | null>[]).map((row) => ({
        emailMasked: String(row.email_masked ?? "—"),
        runs: Number(row.runs ?? 0),
        aiCalled: Number(row.ai_called ?? 0),
        cached: Number(row.cached ?? 0),
        totalTokens: Number(row.total_tokens ?? 0),
        lastAt: (row.last_at as string | null) ?? null,
      }));

  return {
    all: bySpan.get("all") ?? EMPTY_SPAN,
    week: bySpan.get("week") ?? EMPTY_SPAN,
    today: bySpan.get("today") ?? EMPTY_SPAN,
    topCallers,
  };
}

const SCRAP_SAMPLE_MAX = 5000;

async function scrapCounts(db: SupabaseClient): Promise<Scraps> {
  const [total, sample] = await Promise.all([
    n(db.from("scraps").select("user_id", { count: "exact", head: true })),
    db.from("scraps").select("user_id, policy_id").limit(SCRAP_SAMPLE_MAX),
  ]);

  if (sample.error) return { total, users: null, policies: null, sampled: null };

  const rows = (sample.data ?? []) as Array<{ user_id: string; policy_id: string }>;
  return {
    total,
    users: new Set(rows.map((r) => r.user_id)).size,
    policies: new Set(rows.map((r) => r.policy_id)).size,
    sampled: rows.length,
  };
}

async function policyCounts(db: SupabaseClient): Promise<AdminStats["policies"]> {
  const [total, youth, gov24, latestRegisteredAt] = await Promise.all([
    n(head(db, "policies")),
    n(head(db, "policies").eq("source", "youth")),
    n(head(db, "policies").eq("source", "gov24")),
    latest(db, "policies", "source_registered_at"),
  ]);

  return { total, youth, gov24, latestRegisteredAt };
}

function categoryCounts(db: SupabaseClient): Promise<Slice[]> {
  return Promise.all(
    CATEGORIES.map(async (c) => ({
      label: CATEGORY_LABELS[c],
      count: await n(head(db, "policies").overlaps("categories", [c])),
    })),
  );
}

function regionCounts(db: SupabaseClient): Promise<Slice[]> {
  const queries: Array<[string, () => CountQuery]> = [
    ["전국 — 중앙행정기관", () => head(db, "policies").eq("is_nationwide", true).eq("org_type", "중앙행정기관")],
    [
      "전국 — 지역 판별 실패",
      () =>
        head(db, "policies")
          .eq("source", "gov24")
          .eq("is_nationwide", true)
          .or("org_type.is.null,org_type.neq.중앙행정기관"),
    ],
    ["전국 — 온통청년(시도 15개 이상)", () => head(db, "policies").eq("source", "youth").eq("is_nationwide", true)],
    ...CAPITAL_AREA_SIDOS.map(
      (code): [string, () => CountQuery] => [
        SIDO_NAMES[code],
        () => head(db, "policies").overlaps("region_sidos", [code]),
      ],
    ),
    ["시군구까지 판별", () => head(db, "policies").not("region_sigungu", "is", null)],
  ];

  return Promise.all(queries.map(async ([label, q]) => ({ label, count: await n(q()) })));
}

function fillCounts(db: SupabaseClient): Promise<FillRow[]> {
  const queries: Array<[string, FillRow["base"], () => CountQuery]> = [
    ["요약 summary", "all", () => head(db, "policies").not("summary", "is", null)],
    ["지원내용 support_text", "all", () => head(db, "policies").not("support_text", "is", null)],
    ["지원대상 eligibility_text", "all", () => head(db, "policies").not("eligibility_text", "is", null)],
    [
      "지원대상 — 온통청년만",
      "youth",
      () => head(db, "policies").eq("source", "youth").not("eligibility_text", "is", null),
    ],
    ["나이 조건 있음", "all", () => head(db, "policies").or("age_min.not.is.null,age_max.not.is.null")],
    ["사용자구분 있음", "all", () => head(db, "policies").not("audiences", "eq", "{}")],
  ];

  return Promise.all(queries.map(async ([label, base, q]) => ({ label, base, count: await n(q()) })));
}

const SCORE_SAMPLE_MAX = 5000;

async function scoreCounts(db: SupabaseClient): Promise<{ scores: Slice[]; sample: Num; signatures: Num }> {
  const { data, error } = await db
    .from("verdicts")
    .select("verdict, checks, profile_signature")
    .limit(SCORE_SAMPLE_MAX);
  if (error) return { scores: [], sample: null, signatures: null };

  const rows = (data ?? []) as Array<{ verdict: string; checks: string[]; profile_signature: string }>;
  const counted = new Map<Score, number>();
  const signatures = new Set<string>();
  for (const r of rows) {
    const s = scoreOf({ verdict: r.verdict as "eligible" | "unclear" | "ineligible", checks: r.checks ?? [] });
    counted.set(s, (counted.get(s) ?? 0) + 1);
    signatures.add(r.profile_signature);
  }

  return {
    scores: ([5, 4, 3, 2, 1] as Score[]).map((s) => ({
      label: `${s}점 ${SCORE_LABELS[s]}`,
      count: counted.get(s) ?? 0,
    })),
    sample: rows.length,
    signatures: signatures.size,
  };
}

async function verdictCounts(db: SupabaseClient): Promise<AdminStats["verdicts"]> {
  const [total, byVerdict, byDecider, ai, quoteVerified, quoted, ineligibleNoBlockers, latestAt, scored] =
    await Promise.all([
      n(head(db, "verdicts")),
      Promise.all(
        VERDICTS.map(async ([key, label]) => ({ label, count: await n(head(db, "verdicts").eq("verdict", key)) })),
      ),
      Promise.all(
        DECIDERS.map(async ([key, label]) => ({ label, count: await n(head(db, "verdicts").eq("decided_by", key)) })),
      ),
      n(head(db, "verdicts").eq("decided_by", "ai")),
      n(head(db, "verdicts").eq("quote_verified", true)),
      n(head(db, "verdicts").not("quote", "is", null)),
      n(head(db, "verdicts").eq("verdict", "ineligible").eq("blockers", "{}")),
      latest(db, "verdicts", "created_at"),
      scoreCounts(db),
    ]);

  return {
    total,
    byVerdict,
    byDecider,
    ai,
    quoteVerified,
    quoted,
    ineligibleNoBlockers,
    latestAt,
    scores: scored.scores,
    scoreSample: scored.sample,
    signatures: scored.signatures,
  };
}

async function syncStatus(db: SupabaseClient): Promise<SyncStatus[]> {
  const [{ data }, full] = await Promise.all([
    db
      .from("sync_runs")
      .select("source, started_at, finished_at, last_page, fetched_count, upserted_count, error")
      .order("started_at", { ascending: false })
      .limit(100),
    lastFullSync(db),
  ]);

  const runs = (data ?? []) as Array<{
    source: string;
    started_at: string | null;
    finished_at: string | null;
    last_page: number | null;
    fetched_count: number;
    upserted_count: number;
    error: string | null;
  }>;

  return SOURCES.map((source) => {
    const mine = runs.filter((r) => r.source === source);
    const last = mine[0];
    const success = mine.find((r) => !r.error && r.finished_at);

    return {
      source,
      startedAt: last?.started_at ?? null,
      finishedAt: last?.finished_at ?? null,
      lastPage: last?.last_page ?? null,
      fetched: last?.fetched_count ?? 0,
      upserted: last?.upserted_count ?? 0,
      error: last?.error ?? null,
      lastSuccessAt: success?.finished_at ?? null,
      lastFullAt: full[source],
      runCount: mine.length,
    };
  });
}
