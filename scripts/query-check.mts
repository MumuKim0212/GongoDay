import { createClient } from "@supabase/supabase-js";

import { onlyClosed, onlyOpen } from "../src/lib/policies/deadline";
import { fetchPolicies, defaultFilters, PAGE_SIZE } from "../src/lib/policies/query";
import { DEFAULT_CATEGORIES } from "../src/lib/sources/category";
import { env } from "./env.mjs";

const db = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY);

const pass: string[] = [];
const fail: string[] = [];
const check = (ok: boolean, label: string, detail = "") =>
  (ok ? pass : fail).push(`${label}${detail ? ` — ${detail}` : ""}`);

const ME = { birthYear: 1998, regionSido: "11", regionSigungu: "동대문구" };

const browse = { ...defaultFilters(), categories: DEFAULT_CATEGORIES };
const base = { ...browse, conditions: ME };

const withSigungu = await fetchPolicies(db, base);
check(withSigungu.error === null, "조회 오류 없음", withSigungu.error ?? "");

const { count: rowCount } = await onlyOpen(
  db.from("policies").select("id", { count: "exact", head: true }),
);
check(
  withSigungu.totalCount === rowCount,
  "'전체 M건'은 1차 필터를 걸지 않은 수다 (= 마감되지 않은 전체)",
  `${withSigungu.totalCount} / ${rowCount}`,
);

const noSigungu = await fetchPolicies(db, { ...base, conditions: { ...ME, regionSigungu: null } });
const noProfile = await fetchPolicies(db, browse);
check(
  noProfile.filteredCount > noSigungu.filteredCount &&
    noSigungu.filteredCount > withSigungu.filteredCount &&
    withSigungu.filteredCount > 0,
  "조건을 더할수록 좁아진다 (조건 없음 > 시도 > 시도+시군구 > 0)",
  `${noProfile.filteredCount} > ${noSigungu.filteredCount} > ${withSigungu.filteredCount}`,
);
check(
  withSigungu.filteredCount < withSigungu.totalCount,
  "1차 필터를 통과한 수가 '전체 M건'보다 작다",
  `${withSigungu.filteredCount} < ${withSigungu.totalCount}`,
);

check(withSigungu.rows.length === PAGE_SIZE, `1페이지가 ${PAGE_SIZE}건`, `${withSigungu.rows.length}건`);
const page2 = await fetchPolicies(db, { ...base, page: 2 });
const overlap = withSigungu.rows.filter((r) => page2.rows.some((p) => p.id === r.id));
check(overlap.length === 0, "1·2페이지가 겹치지 않는다", `겹침 ${overlap.length}건`);

const dates = withSigungu.rows.map((r) => r.source_registered_at ?? "");
check(
  dates.every((d, i) => i === 0 || dates[i - 1] >= d),
  "source_registered_at 내림차순",
  dates[0]?.slice(0, 10) ?? "",
);

const search = await fetchPolicies(db, { ...defaultFilters(), q: "청년" });
check(
  search.rows.every((r) => r.title.includes("청년")),
  "검색어가 제목에 실제로 들어 있다",
  `${search.filteredCount}건`,
);

const legalOnly = noSigungu.rows.filter(
  (r) => r.audiences.length > 0 && !r.audiences.some((a) => ["개인", "소상공인", "가구"].includes(a)),
);
check(legalOnly.length === 0, "법인/시설/단체 전용이 1페이지에 없다", `${legalOnly.length}건`);

const farmOnly = await fetchPolicies(db, { ...base, categories: ["farm"] });
check(farmOnly.filteredCount >= 0, "분야를 좁히면 0건도 나올 수 있다", `농림축산어업 ${farmOnly.filteredCount}건`);

const noCategory = await fetchPolicies(db, { ...base, categories: [] });
check(noCategory.filteredCount === 0, "분야 전부 끔 → 0건", `${noCategory.filteredCount}건`);
check(noCategory.rows.length === 0, "분야 전부 끔 → 카드 없음", `${noCategory.rows.length}건`);
check(
  noCategory.totalCount === withSigungu.totalCount,
  "분야 전부 꺼도 '전체 M건'은 그대로다",
  `${noCategory.totalCount} / ${withSigungu.totalCount}`,
);

const kw = await fetchPolicies(db, { ...defaultFilters(), q: "청년월세" });
check(kw.filteredCount > 0, "한글 검색어 '청년월세'", `${kw.filteredCount}건`);

const everyone = await fetchPolicies(db, { ...defaultFilters(), conditions: null, q: "청년" });
check(
  everyone.filteredCount === everyone.totalCount && everyone.filteredCount >= search.filteredCount,
  "조건 없이 찾으면 검색어가 맞는 공고를 모두 센다",
  `${everyone.filteredCount} / ${everyone.totalCount}`,
);

const { data: closed } = await onlyClosed(db.from("policies").select("id")).limit(1);
const scraps = await fetchPolicies(db, {
  ...defaultFilters(),
  conditions: null,
  scrapPolicyIds: (closed ?? []).map((r) => r.id as string),
});
check(scraps.rows.length === 1, "마감된 공고도 스크랩 목록에는 남는다", `${scraps.rows.length}건`);

const beyond = await fetchPolicies(db, { ...base, page: 99_999 });
check(
  beyond.error === null && beyond.rows.length === 0,
  "마지막 페이지를 넘겨도 오류가 아니라 빈 페이지다",
  beyond.error ?? "",
);

console.log("PASS");
for (const p of pass) console.log("  ✓ " + p);
if (fail.length) {
  console.log("FAIL");
  for (const f of fail) console.log("  ✗ " + f);
}
console.log(`\n${pass.length}/${pass.length + fail.length} 통과`);
process.exit(fail.length ? 1 : 0);
