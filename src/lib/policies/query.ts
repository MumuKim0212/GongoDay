import type { SupabaseClient } from "@supabase/supabase-js";

import { log } from "@/lib/log";
import { onlyOpen, type Closing } from "@/lib/policies/deadline";
import { AGE_SLACK, INDIVIDUAL_AUDIENCES, ageFromBirthYear } from "@/lib/verdict/gate";
import type { Category } from "@/lib/sources/category";

export const PAGE_SIZE = 10;

export const LIST_COLUMNS =
  "id,source,external_id,title,summary,eligibility_text,org_name,org_type," +
  "is_nationwide,region_sidos,region_sigungu,categories,audiences," +
  "age_min,age_max,eligibility_codes,apply_period,apply_end,closed_reason,source_url,source_registered_at";

export type PolicyListRow = Closing & {
  id: string;
  source: "youth" | "gov24";
  external_id: string;
  title: string;
  summary: string | null;
  eligibility_text: string | null;
  org_name: string | null;
  org_type: string | null;
  is_nationwide: boolean;
  region_sidos: string[];
  region_sigungu: string | null;
  categories: string[];
  audiences: string[];
  age_min: number | null;
  age_max: number | null;
  apply_period: string | null;
  source_url: string | null;
  source_registered_at: string | null;
};

export type Conditions = {
  birthYear: number | null;
  regionSido: string | null;
  regionSigungu: string | null;
};

export type ListFilters = {
  // null: every policy, whoever it is for. Unknown values inside only skip their own check.
  conditions: Conditions | null;
  // null: every category, including 'etc', which has no button. []: none.
  categories: Category[] | null;
  q: string | null;
  // Scraps stay listed after they close.
  scrapPolicyIds: string[] | null;
  page: number;
};

export function defaultFilters(): ListFilters {
  return {
    conditions: { birthYear: null, regionSido: null, regionSigungu: null },
    categories: null,
    q: null,
    scrapPolicyIds: null,
    page: 1,
  };
}

export function applyFilters(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- PostgREST 빌더는 체이닝마다 타입이 바뀐다
  query: any,
  f: ListFilters,
  scope: "filtered" | "total",
) {
  if (f.q) {
    query = query.ilike("title", `%${f.q.replace(/[%_\\]/g, "\\$&")}%`);
  }
  query = f.scrapPolicyIds === null ? onlyOpen(query) : query.in("id", f.scrapPolicyIds);

  if (scope === "total") return query;

  if (f.categories !== null) query = query.overlaps("categories", f.categories);

  if (f.conditions === null) return query;
  const { birthYear, regionSido, regionSigungu } = f.conditions;

  query = query.or(
    `audiences.eq.{},audiences.ov.{${INDIVIDUAL_AUDIENCES.join(",")}}`,
  );

  if (birthYear !== null) {
    const age = ageFromBirthYear(birthYear);
    query = query.or(`age_min.is.null,age_min.lte.${age + AGE_SLACK}`);
    query = query.or(`age_max.is.null,age_max.gte.${age - AGE_SLACK}`);
  }

  if (regionSido !== null) {
    query = query.or(`is_nationwide.is.true,region_sidos.ov.{${regionSido}}`);
  }
  if (regionSigungu !== null) {
    query = query.or(
      `region_sigungu.is.null,region_sigungu.eq.${JSON.stringify(regionSigungu)}`,
    );
  }

  return query;
}

export type ListResult = {
  rows: PolicyListRow[];
  filteredCount: number;
  totalCount: number;
  error: string | null;
};

export async function fetchPolicies(
  supabase: SupabaseClient,
  f: ListFilters,
): Promise<ListResult> {
  const from = (f.page - 1) * PAGE_SIZE;

  if (f.scrapPolicyIds !== null && f.scrapPolicyIds.length === 0) {
    return { rows: [], filteredCount: 0, totalCount: 0, error: null };
  }

  const [filtered, total] = await Promise.all([
    applyFilters(supabase.from("policies").select(LIST_COLUMNS, { count: "exact" }), f, "filtered")
      .order("source_registered_at", { ascending: false, nullsFirst: false })
      .order("id", { ascending: true })
      .range(from, from + PAGE_SIZE - 1),
    applyFilters(
      supabase.from("policies").select("id", { count: "exact", head: true }),
      f,
      "total",
    ),
  ]);

  // PGRST103: the page starts after the last row. That is an empty page, not a failure.
  const failure = filtered.error?.code === "PGRST103" ? total.error : (filtered.error ?? total.error);
  const message: string | null = failure?.message ?? null;
  if (message) log.error("policies.query_failed", { where: "list", page: f.page, message });

  return {
    rows: (filtered.data ?? []) as unknown as PolicyListRow[],
    filteredCount: filtered.count ?? 0,
    totalCount: total.count ?? 0,
    error: message,
  };
}
