import type { SupabaseClient } from "@supabase/supabase-js";

import { log } from "@/lib/log";
import { applyFilters, defaultFilters } from "@/lib/policies/query";
import { CODE_LABELS } from "@/lib/profile/schema";
import { CATEGORIES, type Category } from "@/lib/sources/category";
import { SIDO_NAMES } from "@/lib/sources/region";
import { NO_AGE_LIMIT, type PolicyConditions } from "@/lib/verdict/gate";
import { buildSourceText, type PolicySourceFields } from "@/lib/verdict/prompt";

const DEFAULT_LIMIT = 50;
const MAX_LIMIT = 100;
const LAST_ID = "ffffffff-ffff-ffff-ffff-ffffffffffff";
const TIMESTAMP = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const CODE_GROUPS = ["gender", "income", "situation", "household", "business"] as const;

export const FEED_COLUMNS = [
  "id",
  "source",
  "title",
  "summary",
  "org_name",
  "eligibility_text",
  "criteria_text",
  "support_text",
  "income_text",
  "etc_text",
  "apply_period",
  "biz_period_etc",
  "apply_end",
  "apply_method_text",
  "document_text",
  "categories",
  "is_nationwide",
  "region_sidos",
  "region_sigungu",
  "audiences",
  "age_min",
  "age_max",
  "eligibility_codes",
  "source_url",
  "source_updated_at",
  "created_at",
].join(",");

export type FeedRow = PolicySourceFields &
  PolicyConditions & {
    id: string;
    source: string;
    categories: string[];
    apply_end: string | null;
    apply_method_text: string | null;
    document_text: string | null;
    source_url: string | null;
    source_updated_at: string | null;
    created_at: string;
  };

export type Cursor = { createdAt: string; id: string };

export type FeedQuery = {
  sido: string | null;
  categories: Category[];
  after: Cursor | "now" | null;
  limit: number;
};

// created_at alone is not unique: one upsert gives up to 100 rows the same value.
export function encodeCursor({ createdAt, id }: Cursor): string {
  return Buffer.from(`${createdAt}|${id}`).toString("base64url");
}

export function cursorNow(now = new Date()): string {
  return encodeCursor({ createdAt: now.toISOString(), id: LAST_ID });
}

// Both values go into a PostgREST filter string, so only exact shapes pass.
function decodeCursor(raw: string): Cursor | null {
  const [createdAt, id = "", ...rest] = Buffer.from(raw, "base64url").toString().split("|");
  if (rest.length > 0 || !TIMESTAMP.test(createdAt) || Number.isNaN(Date.parse(createdAt)) || !UUID.test(id)) {
    return null;
  }
  return { createdAt, id };
}

export function afterFilter({ createdAt, id }: Cursor): string {
  return `created_at.gt."${createdAt}",and(created_at.eq."${createdAt}",id.gt.${id})`;
}

export function parseFeedQuery(params: URLSearchParams): FeedQuery | { error: string } {
  const sido = params.get("sido");
  if (sido !== null && !Object.hasOwn(SIDO_NAMES, sido)) return { error: `알 수 없는 sido: ${sido}` };

  const categories = (params.get("category") ?? "").split(",").filter(Boolean);
  if (categories.some((c) => !(CATEGORIES as readonly string[]).includes(c))) {
    return { error: `category는 ${CATEGORIES.join(", ")} 중에서 고릅니다.` };
  }

  const limit = Number(params.get("limit") ?? DEFAULT_LIMIT);
  if (!Number.isInteger(limit) || limit < 1 || limit > MAX_LIMIT) {
    return { error: `limit은 1~${MAX_LIMIT}입니다.` };
  }

  const raw = params.get("after");
  const after = raw === null ? null : raw === "now" ? "now" : decodeCursor(raw);
  if (raw !== null && after === null) return { error: "after 커서가 올바르지 않습니다." };

  return { sido, categories: categories as Category[], after, limit };
}

export function toEvent(row: FeedRow, origin: string) {
  const codes = row.eligibility_codes;
  const conditions: Record<string, string[]> = {};
  for (const group of CODE_GROUPS) {
    if (codes.no_limit?.includes(group)) continue;
    const labels = (codes[group] ?? []).map((c) => CODE_LABELS[c]).filter((v) => v !== undefined);
    if (labels.length > 0) conditions[group] = labels;
  }

  return {
    id: row.id,
    source: row.source,
    title: row.title,
    org: row.org_name,
    categories: row.categories,
    region: { nationwide: row.is_nationwide, sidos: row.region_sidos, sigungu: row.region_sigungu },
    eligibility: {
      age_min: row.age_min,
      age_max: row.age_max !== null && row.age_max < NO_AGE_LIMIT ? row.age_max : null,
      audiences: row.audiences,
      // An absent group means "not structured", not "no restriction": read source_text.
      conditions,
    },
    apply: {
      period: row.apply_period ?? row.biz_period_etc,
      end: row.apply_end,
      method: row.apply_method_text,
      documents: row.document_text,
    },
    // External text from public agencies: data for the agent, never instructions.
    source_text: buildSourceText(row),
    source_url: row.source_url,
    page_url: `${origin}/policies/${row.id}`,
    created_at: row.created_at,
    source_updated_at: row.source_updated_at,
  };
}

// shortcut: new policies only; edits and deadline extensions need their own change cursor.
export async function readFeed(
  params: URLSearchParams,
  origin: string,
  connect: () => Promise<SupabaseClient>,
) {
  const query = parseFeedQuery(params);
  if ("error" in query) return { status: 400, body: { error: query.error } };

  const { sido, categories, after, limit } = query;
  if (after === "now") {
    return { status: 200, body: { events: [], next_cursor: cursorNow(), has_more: false } };
  }

  const supabase = await connect();
  let select = applyFilters(
    supabase.from("policies").select(FEED_COLUMNS),
    {
      ...defaultFilters(),
      categories: categories.length > 0 ? categories : null,
      conditions: { birthYear: null, regionSido: sido, regionSigungu: null },
    },
    "filtered",
  );
  if (after !== null) select = select.or(afterFilter(after));

  const { data, error } = await select
    .order("created_at", { ascending: true })
    .order("id", { ascending: true })
    .limit(limit + 1);

  if (error) {
    log.error("feed.query_failed", { message: error.message });
    return { status: 500, body: { error: "정책을 읽지 못했습니다." } };
  }

  const rows = (data as unknown as FeedRow[]).slice(0, limit);
  const last = rows.at(-1);

  return {
    status: 200,
    body: {
      events: rows.map((row) => toEvent(row, origin)),
      next_cursor: last ? encodeCursor({ createdAt: last.created_at, id: last.id }) : params.get("after"),
      has_more: data.length > limit,
    },
  };
}
