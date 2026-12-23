import type { SupabaseClient } from "@supabase/supabase-js";

import { log } from "@/lib/log";
import { openFilter } from "@/lib/policies/deadline";
import { AGE_SLACK, INDIVIDUAL_AUDIENCES, ageFromBirthYear } from "@/lib/verdict/gate";
import { DEFAULT_CATEGORIES, type Category } from "@/lib/sources/category";

export const PAGE_SIZE = 10;

export const LIST_COLUMNS =
  "id,source,external_id,title,summary,eligibility_text,org_name,org_type," +
  "is_nationwide,region_sidos,region_sigungu,categories,audiences," +
  "age_min,age_max,eligibility_codes,apply_period,apply_end,source_url,source_registered_at";

export type PolicyListRow = {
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
  apply_end: string | null;
  source_url: string | null;
  source_registered_at: string | null;
};

export type ListFilters = {
  birthYear: number | null;
  regionSido: string | null;
  regionSigungu: string | null;
  categories: Category[];
  q: string | null;
  scrapPolicyIds: string[] | null;
  page: number;
};

export function defaultFilters(): ListFilters {
  return {
    birthYear: null,
    regionSido: null,
    regionSigungu: null,
    categories: DEFAULT_CATEGORIES,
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
  if (f.scrapPolicyIds !== null) query = query.in("id", f.scrapPolicyIds);

  query = query.or(openFilter());

  if (scope === "total") return query;

  if (f.categories.length > 0) query = query.overlaps("categories", f.categories);

  query = query.or(
    `audiences.eq.{},audiences.ov.{${INDIVIDUAL_AUDIENCES.join(",")}}`,
  );

  if (f.birthYear !== null) {
    const age = ageFromBirthYear(f.birthYear);
    query = query.or(`age_min.is.null,age_min.lte.${age + AGE_SLACK}`);
    query = query.or(`age_max.is.null,age_max.gte.${age - AGE_SLACK}`);
  }

  if (f.regionSido !== null) {
    query = query.or(`is_nationwide.is.true,region_sidos.ov.{${f.regionSido}}`);
  }
  if (f.regionSigungu !== null) {
    query = query.or(
      `region_sigungu.is.null,region_sigungu.eq.${JSON.stringify(f.regionSigungu)}`,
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

  if (f.categories.length === 0) {
    const total = await applyFilters(
      supabase.from("policies").select("id", { count: "exact", head: true }),
      f,
      "total",
    );
    const message: string | null = total.error?.message ?? null;
    if (message) log.error("policies.query_failed", { where: "total", message });
    return { rows: [], filteredCount: 0, totalCount: total.count ?? 0, error: message };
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

  const message: string | null = filtered.error?.message ?? total.error?.message ?? null;
  if (message) log.error("policies.query_failed", { where: "list", page: f.page, message });

  return {
    rows: (filtered.data ?? []) as unknown as PolicyListRow[],
    filteredCount: filtered.count ?? 0,
    totalCount: total.count ?? 0,
    error: message,
  };
}
