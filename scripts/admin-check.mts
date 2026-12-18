import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createClient } from "@supabase/supabase-js";

import { fetchAdminStats } from "../src/lib/admin/stats";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const env = Object.fromEntries(
  fs.readFileSync(path.join(repoRoot, ".env.local"), "utf8").split("\n")
    .map((l) => l.trim()).filter((l) => l && !l.startsWith("#") && l.includes("="))
    .map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1)]),
);

const db = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const s = await fetchAdminStats(db);

const pass: string[] = [];
const fail: string[] = [];
const check = (ok: boolean, label: string, detail = "") =>
  (ok ? pass : fail).push(`${label}${detail ? ` — ${detail}` : ""}`);

const num = (v: number | null) => (v === null ? "실패" : v.toLocaleString("ko-KR"));

console.log(`\n집계 ${s.dbMs}ms`);

console.log("\n[공고]");
console.log(`  전체 ${num(s.policies.total)} · 온통청년 ${num(s.policies.youth)} · 정부24 ${num(s.policies.gov24)}`);
console.log(`  최신 등록 ${s.policies.latestRegisteredAt ?? "없음"}`);

console.log("\n[분야]");
for (const c of s.categories) console.log(`  ${c.label.padEnd(12)} ${num(c.count)}`);

console.log("\n[지역]");
for (const r of s.regions) console.log(`  ${r.label.padEnd(24)} ${num(r.count)}`);

console.log("\n[채움률]");
for (const f of s.fill) {
  const base = f.base === "youth" ? s.policies.youth : s.policies.total;
  const pct = f.count !== null && base ? ` (${((f.count / base) * 100).toFixed(1)}%)` : "";
  console.log(`  ${f.label.padEnd(26)} ${num(f.count)}${pct}`);
}

console.log("\n[판정]");
console.log(`  전체 ${num(s.verdicts.total)} · AI ${num(s.verdicts.ai)} · 검증통과 ${num(s.verdicts.quoteVerified)}`);
console.log(`  아님인데 blockers 빔 ${num(s.verdicts.ineligibleNoBlockers)}`);
for (const v of s.verdicts.byVerdict) console.log(`  ${v.label.padEnd(12)} ${num(v.count)}`);
for (const d of s.verdicts.byDecider) console.log(`  ${d.label.padEnd(12)} ${num(d.count)}`);

console.log("\n[사용자]");
console.log(`  전체 세션 ${num(s.users.total)} · 익명 ${num(s.users.anon)} · 로그인 ${num(s.users.identified)}`);
console.log(`  조건 등록  익명 ${num(s.users.anonProfiled)} · 로그인 ${num(s.users.identifiedProfiled)}`);
console.log(`  스크랩 ${num(s.scraps.total)} (사용자 ${num(s.scraps.users)} · 정책 ${num(s.scraps.policies)})`);

console.log("\n[호출 · 비용]");
for (const [label, u] of [["누적", s.usage.all], ["최근 7일", s.usage.week], ["오늘", s.usage.today]] as const) {
  console.log(
    `  ${label.padEnd(8)} 배치 ${num(u.runs)} · 요청 ${num(u.requested)} · 캐시 ${num(u.cached)} · 게이트 ${num(u.gateBlocked)} · 호출 ${num(u.aiCalled)} (실패 ${num(u.aiFailed)}) · 토큰 ${num(u.promptTokens)}+${num(u.outputTokens)}`,
  );
}
console.log(`  상위 로그인 사용자 ${s.usage.topCallers.length}명`);

console.log("\n[수집]");
for (const r of s.sync) {
  console.log(`  ${r.source.padEnd(6)} 성공 ${r.lastSuccessAt ?? "없음"} · 실행 ${r.runCount}건 · last_page ${r.lastPage} · ${r.error ?? "오류 없음"}`);
}

const nulls = [
  s.policies.total, s.policies.youth, s.policies.gov24,
  ...s.categories.map((c) => c.count),
  ...s.regions.map((r) => r.count),
  ...s.fill.map((f) => f.count),
  s.verdicts.total, s.verdicts.quoted, s.verdicts.quoteVerified,
].filter((v) => v === null).length;
check(nulls === 0, "조회 실패 0건", `${nulls}건 실패`);

check(s.users.total !== null, "admin_user_counts() 가 있다 (없으면 schema.sql의 §2.8을 올려야 한다)");
if (s.users.total !== null) {
  check(
    (s.users.anon ?? 0) + (s.users.identified ?? 0) === s.users.total,
    "익명 + 로그인 = 전체 세션",
    `${num(s.users.anon)} + ${num(s.users.identified)} vs ${num(s.users.total)}`,
  );
  check((s.users.anonProfiled ?? 0) <= (s.users.anon ?? 0), "조건 등록한 익명 ≤ 익명 전체");
  check(
    (s.users.identifiedProfiled ?? 0) <= (s.users.identified ?? 0),
    "조건 등록한 로그인 ≤ 로그인 전체",
  );
}

check(s.usage.all.runs !== null, "admin_usage_stats() 가 있다");
if (s.usage.all.runs !== null) {
  const u = s.usage.all;
  check(
    (u.cached ?? 0) + (u.gateBlocked ?? 0) + (u.aiCalled ?? 0) <= (u.requested ?? 0),
    "캐시 + 게이트 + 호출 ≤ 요청",
    `${num(u.cached)} + ${num(u.gateBlocked)} + ${num(u.aiCalled)} vs ${num(u.requested)}`,
  );
  check((u.aiFailed ?? 0) <= (u.aiCalled ?? 0), "실패 ≤ 호출");
  check((s.usage.today.aiCalled ?? 0) <= (s.usage.week.aiCalled ?? 0), "오늘 호출 ≤ 최근 7일");
  check((s.usage.week.aiCalled ?? 0) <= (u.aiCalled ?? 0), "최근 7일 호출 ≤ 누적");
  if ((u.aiCalled ?? 0) > 0) {
    check(
      (u.promptTokens ?? 0) > 0,
      "호출이 있으면 토큰도 있다 (0이면 usageMetadata가 안 온다)",
      `호출 ${num(u.aiCalled)} · 토큰 ${num(u.promptTokens)}`,
    );
  }
  check(
    s.usage.topCallers.every((c) => c.emailMasked.includes("***")),
    "상위 사용자 이메일이 가려져 있다",
    s.usage.topCallers.map((c) => c.emailMasked).join(", "),
  );
}

check(s.scraps.total !== null, "스크랩 집계를 읽었다");

check(
  (s.policies.total ?? 0) >= 13662,
  "전체 13,662건 이상 (기준선: 2026-08 전량 수집)",
  num(s.policies.total),
);
check(
  (s.policies.youth ?? 0) + (s.policies.gov24 ?? 0) === s.policies.total,
  "소스별 합 = 전체",
);

const catSum = s.categories.reduce((a, c) => a + (c.count ?? 0), 0);
check(catSum >= (s.policies.total ?? 0), "분야 합 ≥ 전체 (중복 소속)", num(catSum));
check(s.categories.every((c) => (c.count ?? 0) > 0 || c.label === "기타"), "빈 분야 없음");

const sido = (name: string) => s.regions.find((r) => r.label === name)?.count ?? null;
check((sido("서울특별시") ?? 0) > 0 && (sido("경기도") ?? 0) > 0, "수도권 시도별 건수 > 0");
check((s.regions.find((r) => r.label.includes("판별 실패"))?.count ?? 0) > 0, "판별 실패 집계가 잡힌다");

const audiences = s.fill.find((f) => f.label === "사용자구분 있음")?.count ?? 0;
check(audiences > 0 && audiences <= (s.policies.gov24 ?? 0), "사용자구분은 정부24에만 있다", num(audiences));

const youthElig = s.fill.find((f) => f.base === "youth")?.count ?? 0;
const youthPct = (youthElig / (s.policies.youth ?? 1)) * 100;
check(
  Math.abs(youthPct - 33.7) <= 3,
  "온통청년 지원대상 채움률 33.7% ±3%p (벗어나면 프롬프트 설계 근거를 다시 본다)",
  `${youthPct.toFixed(1)}%`,
);

const v = s.verdicts;
if ((v.total ?? 0) === 0) {
  console.log("\n판정이 0건이라 판정 검사는 건너뛴다.");
} else {
  const sum = (rows: typeof v.byVerdict) => rows.reduce((a, r) => a + (r.count ?? 0), 0);
  check(sum(v.byVerdict) === v.total, "결과 분포 합 = 전체", `${sum(v.byVerdict)} vs ${num(v.total)}`);
  check(sum(v.byDecider) === v.total, "판정 주체 합 = 전체", `${sum(v.byDecider)} vs ${num(v.total)}`);

  check(v.quoted === v.quoteVerified, "quote 있음 = quote_verified (분모로 쓰면 안 되는 이유)", `${num(v.quoted)} / ${num(v.quoteVerified)}`);

  check(
    (v.quoteVerified ?? 0) <= (v.ai ?? 0),
    "인용 검증 통과 ≤ AI 판정 (코드 게이트는 인용을 남기지 않는다)",
    `${num(v.quoteVerified)} / ${num(v.ai)}`,
  );

  check(
    (v.signatures ?? 0) > 0 && (v.signatures ?? 0) <= (v.scoreSample ?? 0),
    "서명 종류 수가 0 < n ≤ 표본",
    `${num(v.signatures)} / ${num(v.scoreSample)}`,
  );

  const noBlockers = v.ineligibleNoBlockers ?? 0;
  const ineligible = v.byVerdict.find((r) => r.label === "아님")?.count ?? 0;
  check(noBlockers <= ineligible, "blockers 빈 '아님' ≤ 전체 '아님'", `${noBlockers} / ${ineligible}`);
  if (noBlockers > 0) {
    console.log(`\n⚠ '아님' ${ineligible}건 중 ${noBlockers}건에 blockers가 없다 — 카드 설명이 reason 한 줄뿐이다.`);
  }
}

console.log(`\n통과 ${pass.length} / 실패 ${fail.length}`);
for (const f of fail) console.log(`  ✗ ${f}`);
process.exit(fail.length > 0 ? 1 : 0);
