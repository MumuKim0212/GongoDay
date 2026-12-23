import { runNotifyBatch, type NotifyDeps, type NotifyPolicy, type NotifyStats, type Recipient } from "../src/lib/notify/batch";
import { applyEndDate, isExpired, needsPeriodCheck, todayInSeoul } from "../src/lib/policies/deadline";
import { afterFilter, cursorNow, encodeCursor, parseFeedQuery, toEvent } from "../src/lib/policies/feed";
import { normalizeProfile } from "../src/lib/profile/normalize";
import { createFeedMcp } from "../src/lib/policies/mcp";
import { safeRedirectPath } from "../src/lib/redirect";
import { toCategories } from "../src/lib/sources/category";
import * as gov24 from "../src/lib/sources/gov24";
import { gov24Region, youthRegion } from "../src/lib/sources/region";
import { timestamp } from "../src/lib/sources/types";
import * as youth from "../src/lib/sources/youth";
import type { Profile } from "../src/lib/verdict/gate";
import { profileSignature } from "../src/lib/verdict/signature";
import type { DecidedVerdict } from "../src/lib/verdict/validate";

let passed = 0;
const failed: string[] = [];
const check = (ok: boolean, label: string) => (ok ? passed++ : failed.push(label));
const same = (a: unknown, b: unknown, label: string) =>
  check(JSON.stringify(a) === JSON.stringify(b), `${label} — ${JSON.stringify(a)}`);

same(applyEndDate("20260119 ~ 20260209"), "2026-02-09", "온통청년 기간");
same(applyEndDate("20250101 ~ 20250131\\N20260301 ~ 20260331"), "2026-03-31", "여러 구간은 가장 늦은 마감일");
same(applyEndDate("2026.03.02.~2026.03.20."), "2026-03-20", "점 구분 날짜");
same(applyEndDate("2026-03-02 ~ 2026-03-20"), "2026-03-20", "하이픈 날짜");
for (const text of [null, "", "상시신청", "매년 2월", "2025.01.01.~2025.12.31. (매년)", "20260230 ~ 20260231", "20260301 ~ 20260101"]) {
  same(applyEndDate(text), null, `해석하지 않는 기간 ${text}`);
}
check(!isExpired("2026-12-18", "2026-12-18"), "마감 당일은 열려 있다");
check(isExpired("2026-12-17", "2026-12-18"), "마감 다음 날은 닫힌다");
check(!isExpired(null, "2026-12-18"), "마감일을 모르면 열려 있다");
same(todayInSeoul(new Date("2026-12-17T15:30:00Z")), "2026-12-18", "오늘은 한국 날짜");
check(needsPeriodCheck("매년 2월", null) && !needsPeriodCheck("상시신청", null), "기간 확인 필요 표시");

const HONEST: Profile = normalizeProfile({ birth_year: 1998, region_sido: "11", region_sigungu: "동대문구" });
for (const [field, value] of [
  ["gender", "X"],
  ["income_bracket", "X"],
  ["situations", ["X"]],
  ["business_status", "X"],
] as const) {
  const forged = normalizeProfile({ ...HONEST, [field]: value });
  same(forged, HONEST, `없는 ${field} 값은 버린다`);
}
same(normalizeProfile({ region_sido: "99", region_sigungu: "X" }).region_sido, null, "없는 시도");
same(normalizeProfile({ region_sido: "11", region_sigungu: "아무말" }).region_sigungu, null, "없는 시군구");
same(normalizeProfile({ region_sigungu: "동대문구" }).region_sigungu, null, "시도 없는 시군구");
same(normalizeProfile({ birth_year: 1500 }).birth_year, null, "범위 밖 생년");
same(normalizeProfile({ situations: ["JA0326", "JA0326"] }).situations, ["JA0326"], "중복 코드 제거");
check(/^p=[0-9a-f]{32}\|r=[0-9a-f]{32}$/.test(profileSignature(HONEST)), "서명은 SHA-256 앞 128비트");

for (const [input, expected] of [
  ["/profile", "/profile"],
  ["/policies/1?view=list#guide", "/policies/1?view=list#guide"],
  ["//evil.com", "/x"],
  ["/\\evil.com", "/x"],
  ["/.//evil.com", "/x"],
  ["/\t/evil.com", "/x"],
  ["https://evil.com", "/x"],
  [null, "/x"],
] as const) {
  same(safeRedirectPath(input, "/x"), expected, `리다이렉트 ${input}`);
}

same(gov24Region("서울특별시 동대문구", "시군구", "").region_sigungu, "동대문구", "시군구 파싱");
for (const org of ["경기도 농업기술원", "서울특별시 한강미래본부", "인천광역시 상수도사업본부"]) {
  same(gov24Region(org, "광역시도", "").region_sigungu, null, `${org}는 시군구가 아니다`);
}
check(gov24Region("교육부", "중앙행정기관", "").is_nationwide, "중앙부처는 전국");
same(youthRegion("11110,41110").region_sidos, ["11", "41"], "온통청년 시도");

const youthPolicy = youth.toPolicy({ plcyNo: "1", plcyNm: "청년", aplyYmd: "20260101 ~ 20260131", sprtTrgtMinAge: "0" });
same([youthPolicy.apply_end, youthPolicy.age_min], ["2026-01-31", null], "온통청년 변환");
const govPolicy = gov24.toPolicy({ svc: { 서비스ID: "g1", 신청기한: "상시신청" }, cond: { JA0101: "Y" } });
same([govPolicy.apply_end, govPolicy.eligibility_codes.gender], [null, ["JA0101"]], "정부24 변환");
same(timestamp("20260102030405"), "2026-01-02T03:04:05Z", "시각 변환");
same([toCategories("없는분야"), toCategories("")], [["etc"], []], "모르는 분야와 빈 분야");

const policies: NotifyPolicy[] = Array.from({ length: 12 }, (_, i) => ({
  id: `p${i}`,
  title: `정책 ${i}`,
  summary: null,
  org_name: null,
  eligibility_text: null,
  criteria_text: null,
  support_text: null,
  income_text: null,
  etc_text: null,
  apply_period: null,
  biz_period_etc: null,
  age_min: null,
  age_max: null,
  is_nationwide: true,
  region_sidos: [],
  region_sigungu: null,
  audiences: [],
  eligibility_codes: {},
}));

const recipient: Recipient = { ...HONEST, id: "u1", telegram_chat_id: "1", telegram_notify_min_score: 1 };

const ELIGIBLE: DecidedVerdict = {
  verdict: "eligible",
  decided_by: "ai",
  reason: "",
  quote: null,
  quote_verified: false,
  blockers: [],
  checks: [],
};

async function notify(options: { callMs: number; sendMs: number; quota: number }) {
  let clock = 0;
  let quota = options.quota;
  const verdicts = new Set<string>();
  const sent = new Set<string>();
  const checked = new Set<string>();
  let calls = 0;
  let sends = 0;
  let runs = 0;
  const cache = new Map<string, DecidedVerdict & { policy_id: string; profile_signature: string }>();

  while (checked.size < policies.length && runs < 10 && (runs === 0 || options.quota > 100)) {
    runs++;
    clock = 0;
    const stats: NotifyStats = {
      policiesFound: 0,
      checked: 0,
      recipients: 1,
      aiCalled: 0,
      aiFailed: 0,
      sent: 0,
      sendFailed: 0,
      promptTokens: 0,
      outputTokens: 0,
    };
    const deps: NotifyDeps = {
      elapsedMs: () => clock,
      aiEnabled: true,
      loadCache: async (ids) => [...cache.values()].filter((r) => ids.includes(r.policy_id)),
      loadSent: async (ids) =>
        [...sent].map((p) => ({ policy_id: p, profile_id: "u1" })).filter((r) => ids.includes(r.policy_id)),
      reserve: async (want) => {
        const granted = Math.min(want, quota);
        quota -= granted;
        return granted;
      },
      judge: async () => {
        calls++;
        clock += options.callMs;
        return { decided: ELIGIBLE, usage: { promptTokens: 1, outputTokens: 1 }, failed: false };
      },
      saveVerdicts: async (rows) => {
        for (const row of rows) {
          cache.set(row.policy_id, row);
          verdicts.add(row.policy_id);
        }
      },
      send: async () => {
        sends++;
        clock += options.sendMs;
        return true;
      },
      recordSent: async (policyId) => void sent.add(policyId),
      markChecked: async (ids) => {
        ids.forEach((id) => checked.add(id));
        return ids.length;
      },
    };
    await runNotifyBatch(
      policies.filter((p) => !checked.has(p.id)),
      [recipient],
      stats,
      deps,
    );
  }
  return { calls, sends, runs, checked: checked.size, sent: sent.size };
}

same(await notify({ callMs: 100, sendMs: 100, quota: 1000 }), { calls: 12, sends: 12, runs: 1, checked: 12, sent: 12 }, "한 번에 끝나는 배치");
const slow = await notify({ callMs: 4000, sendMs: 2000, quota: 1000 });
check(slow.runs > 1, `느리면 여러 번에 나눠 처리한다 — ${slow.runs}`);
same([slow.calls, slow.sends, slow.checked], [12, 12, 12], "나눠 처리해도 호출과 발송이 중복되지 않는다");
same(await notify({ callMs: 100, sendMs: 100, quota: 3 }), { calls: 3, sends: 3, runs: 1, checked: 3, sent: 3 }, "한도를 넘긴 정책은 남겨 둔다");

const feed = (query: string) => parseFeedQuery(new URLSearchParams(query));
const cursor = { createdAt: "2026-12-18T06:43:33.123456+00:00", id: "0f8fad5b-d9cb-469f-a165-70867728950e" };
same(feed(""), { sido: null, categories: [], after: null, limit: 50 }, "피드 기본값");
same(
  feed(`sido=11&category=job,housing&limit=10&after=${encodeCursor(cursor)}`),
  { sido: "11", categories: ["job", "housing"], after: cursor, limit: 10 },
  "피드 조건과 커서 (마이크로초 보존)",
);
same(feed(`after=${cursorNow(new Date("2026-12-22T00:00:00Z"))}`), {
  sido: null,
  categories: [],
  after: { createdAt: "2026-12-22T00:00:00.000Z", id: "ffffffff-ffff-ffff-ffff-ffffffffffff" },
  limit: 50,
}, "지금부터 구독하는 커서는 다시 읽힌다");
for (const bad of [
  "sido=99",
  "sido=toString",
  "category=job,x",
  "limit=0",
  "limit=101",
  "limit=1.5",
  "after=",
  "after=abc",
  `after=${encodeCursor({ ...cursor, id: `${cursor.id},id.neq.x` })}`,
  `after=${encodeCursor({ ...cursor, createdAt: '2026-12-18T00:00:00Z",id.neq."x' })}`,
  `after=${encodeCursor({ ...cursor, createdAt: "2026-99-99T00:00:00Z" })}`,
]) {
  check("error" in feed(bad), `잘못된 피드 요청 거절 ${bad}`);
}
same(
  afterFilter(cursor),
  `created_at.gt."${cursor.createdAt}",and(created_at.eq."${cursor.createdAt}",id.gt.${cursor.id})`,
  "같은 시각의 행은 id로 이어 읽는다",
);
const event = toEvent(
  {
    ...policies[0],
    source: "gov24",
    categories: ["job"],
    apply_end: null,
    apply_method_text: "방문",
    document_text: null,
    source_url: null,
    source_updated_at: null,
    created_at: cursor.createdAt,
    age_max: 120,
    eligibility_codes: { gender: ["JA0101"], income: ["JA0201"], no_limit: ["income"], unknown: { a: 1 } },
  },
  "https://x.test",
);
same(event.eligibility.conditions, { gender: ["남성"] }, "코드는 라벨로, 제한 없음과 의미 불명 코드는 뺀다");
same([event.eligibility.age_max, event.page_url], [null, "https://x.test/policies/p0"], "120세는 상한 없음");

// Any PostgREST builder call returns the same chain; awaiting it yields no rows.
let dbReads = 0;
const chain: object = new Proxy({}, {
  get: (_, key) =>
    key === "then"
      ? (resolve: (v: unknown) => void) => (dbReads++, resolve({ data: [], error: null }))
      : () => chain,
});
const mcp = createFeedMcp(async () => ({ from: () => chain }) as never);
const rpc = async (message: unknown) => {
  const res = await mcp(new Request("https://x.test/api/mcp", {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream" },
    body: JSON.stringify(message),
  }));
  const text = await res.text();
  const json = text.startsWith("{") ? text : (/^data: (.*)$/m.exec(text)?.[1] ?? "null");
  return { status: res.status, body: JSON.parse(json) };
};
const tool = (args: object) =>
  rpc({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "list_new_policies", arguments: args } });

const listed = await rpc({ jsonrpc: "2.0", id: 1, method: "tools/list" });
same(listed.body.result.tools.map((t: { name: string }) => t.name), ["list_new_policies"], "MCP 도구 목록");
const fed = await tool({ sido: "11", category: ["housing"] });
same(
  [fed.body.result.isError, JSON.parse(fed.body.result.content[0].text), dbReads],
  [false, { events: [], next_cursor: null, has_more: false }, 1],
  "MCP 도구가 피드를 읽는다",
);
check((await tool({ sido: "99" })).body.result.isError === true, "MCP도 잘못된 sido를 거절");
const batch = await rpc([{ jsonrpc: "2.0", id: 1, method: "tools/list" }]);
same([batch.status, batch.body.error.code, dbReads], [400, -32600, 1], "묶음 요청은 거절 (호출 제한 우회)");

// Which requests make the proxy create an anonymous user.
process.env.NEXT_PUBLIC_SUPABASE_URL ??= "http://supabase.test";
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ??= "test-anon";
const { proxy } = await import("../src/proxy");
const { NextRequest } = await import("next/server");
const realFetch = globalThis.fetch;
let signups = 0;
globalThis.fetch = async (input) => {
  if (String(input).includes("/auth/v1/signup")) signups++;
  return Response.json({});
};
const signupsFor = async (path: string, dest?: string) => {
  signups = 0;
  await proxy(new NextRequest(`https://x.test${path}`, { headers: dest ? { "sec-fetch-dest": dest } : {} }));
  return signups;
};
same(await signupsFor("/policies/1", "document"), 1, "브라우저가 화면을 열면 익명 세션을 만든다");
same(await signupsFor("/policies/1"), 0, "에이전트·크롤러 요청에는 만들지 않는다");
same(await signupsFor("/api/events", "document"), 0, "API 주소에는 만들지 않는다");
globalThis.fetch = realFetch;

for (const label of failed) console.log(`  ✗ ${label}`);
console.log(`\n${passed}/${passed + failed.length} 통과`);
process.exit(failed.length ? 1 : 0);
