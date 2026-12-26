import fs from "node:fs";

import {
  runNotifyBatch,
  type NotifyDeps,
  type NotifyPolicy,
  type NotifyStats,
  type Recipient,
  type SendOutcome,
} from "../src/lib/notify/batch";
import {
  applyEndDate,
  closedLabel,
  closesSoon,
  dDay,
  deadlineText,
  isExpired,
  needsPeriodCheck,
  opensOn,
  readablePeriod,
  todayInSeoul,
} from "../src/lib/policies/deadline";
import { afterFilter, cursorNow, encodeCursor, parseFeedQuery, toEvent } from "../src/lib/policies/feed";
import { introduce } from "../src/lib/profile/introduce";
import { normalizeProfile } from "../src/lib/profile/normalize";
import { createFeedMcp } from "../src/lib/policies/mcp";
import { safeRedirectPath } from "../src/lib/redirect";
import { toCategories } from "../src/lib/sources/category";
import * as gov24 from "../src/lib/sources/gov24";
import { gov24Region, youthRegion } from "../src/lib/sources/region";
import { link, timestamp } from "../src/lib/sources/types";
import * as youth from "../src/lib/sources/youth";
import { delistCutoff } from "../src/lib/sync/delisted";
import type { Profile } from "../src/lib/verdict/gate";
import { requestVerdicts } from "../src/lib/verdict/request";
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
for (const [closed_reason, apply_end, expected] of [
  [null, null, null],
  [null, "2026-12-18", null],
  [null, "2026-12-17", "마감"],
  ["ended", null, "마감"],
  ["delisted", "2027-01-01", "원문 삭제됨"],
] as const) {
  same(closedLabel({ closed_reason, apply_end }, "2026-12-18"), expected, `마감 표시 ${closed_reason} ${apply_end}`);
}
same([dDay("2026-12-18", "2026-12-18"), dDay("2027-01-01", "2026-12-18")], ["D-DAY", "D-14"], "남은 날");
same(
  ["2027-01-17", "2027-01-18", null].map((end) => closesSoon(end, "2026-12-18")),
  [true, false, false],
  "남은 날은 30일 안일 때만 보여준다",
);
for (const [period, end, expected] of [
  ["20260101 ~ 20261231", "2026-12-31", "12월 31일까지"],
  ["20260101 ~ 20270131", "2027-01-31", "2027년 1월 31일까지"],
  ["상시신청", null, "상시 신청"],
  ["매년 2월", null, "기간 확인 필요"],
] as const) {
  same(deadlineText(period, end, "2026-12-18"), expected, `마감 문구 ${period}`);
}
for (const [period, expected] of [
  ["20260101 ~ 20261231", null],
  ["20270104 ~ 20270131", "2027-01-04"],
  ["20260101 ~ 20260131, 20270301 ~ 20270331, 20270104 ~ 20270131", "2027-01-04"],
  ["상시", null],
  [null, null],
] as const) {
  same(opensOn(period, "2026-12-18"), expected, `접수 시작일 ${period}`);
}
same(readablePeriod("20260101 ~ 20261231"), "2026.1.1 ~ 12.31", "기간 읽기 쉽게");
same(readablePeriod("2026.11.02.~2027.01.15. (매년)"), "2026.11.2 ~ 2027.1.15 (매년)", "해를 넘기는 기간");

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

for (const [conditions, expected] of [
  [{ birth_year: 1998, region_sido: "11", region_sigungu: "마포구", situations: ["JA0327"] }, ["서울 마포구", ["1998년생", "구직자"], "가", []]],
  [{ birth_year: 1998 }, [null, ["1998년생"], "이", []]],
  [{ region_sido: "41" }, ["경기", [], "가", []]],
  [{ household: ["JA0404"] }, [null, [], "가", ["1인가구"]]],
  [{ situations: ["JA0328"] }, [null, [], "가", ["다른 조건 1개"]]],
  [{ situations: ["JA0327", "JA0326", "JA0328"], household: ["JA0404"] }, [null, ["구직자"], "가", ["1인가구", "근로자/직장인 외 1개"]]],
] as const) {
  same(Object.values(introduce(normalizeProfile(conditions))), expected, `조건 문장 ${JSON.stringify(conditions)}`);
}

for (const [input, expected] of [
  ["/profile", "/profile"],
  ["/policies/1?view=list#guide", "/policies/1?view=list#guide"],
  ["//evil.com", "/x"],
  ["/\\evil.com", "/x"],
  ["/.//evil.com", "/x"],
  ["/\t/evil.com", "/x"],
  ["https://evil.com", "/x"],
  ["//", "/x"],
  [["/a", "/b"], "/x"],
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
for (const [code, raw, expected] of [
  ["0057001", { aplyYmd: "20260101 ~ 20260131\\N20260301 ~ 20260331" }, ["20260101 ~ 20260131, 20260301 ~ 20260331", null]],
  ["0057002", { bizPrdEtcCn: "연중" }, ["상시 (사업기간 연중)", null]],
  ["0057002", {}, ["상시", null]],
  ["0057003", {}, [null, "ended"]],
] as const) {
  const p = youth.toPolicy({ plcyNo: "1", aplyPrdSeCd: code, ...raw });
  same([p.apply_period, p.closed_reason], expected, `온통청년 신청기간 구분 ${code}`);
}
for (const [raw, expected] of [
  ["https://a.go.kr/b", "https://a.go.kr/b"],
  ["www.a.go.kr/b?c=1", "http://www.a.go.kr/b?c=1"],
  ["전화문의", null],
  ["javascript:alert(1)", null],
] as const) {
  same(link(raw), expected, `원문 주소 ${raw}`);
}
const govPolicy = gov24.toPolicy({ svc: { 서비스ID: "g1", 신청기한: "상시신청" }, cond: { JA0101: "Y" } });
same([govPolicy.apply_end, govPolicy.eligibility_codes.gender], [null, ["JA0101"]], "정부24 변환");
same(timestamp("20260102030405"), "2026-01-02T03:04:05+09:00", "원본 시각은 한국 시간이다");
same([toCategories("없는분야"), toCategories("")], [["etc"], []], "모르는 분야와 빈 분야");

const now = Date.parse("2026-12-24T00:00:00Z");
same(delistCutoff([], now), null, "완주 기록이 없으면 아무것도 닫지 않는다");
same(delistCutoff(["2026-12-23T00:00:00Z"], now), null, "한 번 빠진 것으로는 닫지 않는다");
same(
  delistCutoff(["2026-12-23T00:00:00Z", "2026-12-22T00:00:00Z"], now),
  "2026-12-21T00:00:00.000Z",
  "순회가 잦아도 3일은 기다린다",
);
same(
  delistCutoff(["2026-12-20T00:00:00Z", "2026-12-10T00:00:00Z"], now),
  "2026-12-10T00:00:00.000Z",
  "순회가 뜸하면 두 번 빠질 때까지 기다린다",
);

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

// NotifyPolicy is everything a verdict reads, so its keys are the columns whose edits must drop old verdicts.
const schemaSql = fs.readFileSync(new URL("../supabase/schema.sql", import.meta.url), "utf8");
const staleTrigger = /trigger policies_drop_stale_verdicts[\s\S]*?is distinct from/.exec(schemaSql)?.[0] ?? "";
same(
  [...staleTrigger.matchAll(/old\.(\w+)/g)].map((m) => m[1]).sort(),
  Object.keys(policies[0]).filter((key) => key !== "id").sort(),
  "판정에 쓰는 열이 바뀌면 옛 판정을 버린다 (schema.sql)",
);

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

async function notify(options: {
  callMs: number;
  sendMs: number;
  quota: number;
  outcome?: (nthSend: number) => SendOutcome;
  outage?: { billed: boolean };
}) {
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
      loadCache: async (ids) => [...cache.values()].filter((r) => ids.includes(r.policy_id)),
      loadSent: async (ids) =>
        [...sent].map((p) => ({ policy_id: p, profile_id: "u1" })).filter((r) => ids.includes(r.policy_id)),
      reserve: async (want) => {
        const granted = Math.min(want, quota);
        quota -= granted;
        return granted;
      },
      refund: async (count) => void (quota += count),
      judge: async () => {
        calls++;
        clock += options.callMs;
        return {
          decided: ELIGIBLE,
          usage: { promptTokens: 1, outputTokens: 1 },
          failed: options.outage !== undefined,
          billed: options.outage?.billed ?? true,
        };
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
        return options.outcome?.(sends) ?? "sent";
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
  return { calls, sends, runs, checked: checked.size, sent: sent.size, quota };
}

const quick = { callMs: 100, sendMs: 100 };
same(
  await notify({ ...quick, quota: 1000 }),
  { calls: 12, sends: 12, runs: 1, checked: 12, sent: 12, quota: 988 },
  "한 번에 끝나는 배치",
);
const slow = await notify({ callMs: 4000, sendMs: 2000, quota: 1000 });
check(slow.runs > 1, `느리면 여러 번에 나눠 처리한다 — ${slow.runs}`);
same([slow.calls, slow.sends, slow.checked], [12, 12, 12], "나눠 처리해도 호출과 발송이 중복되지 않는다");
same(
  await notify({ ...quick, quota: 3 }),
  { calls: 3, sends: 3, runs: 1, checked: 3, sent: 3, quota: 0 },
  "한도를 넘긴 정책은 남겨 둔다",
);
same(
  await notify({ ...quick, quota: 1000, outcome: (nth) => (nth === 4 ? "retry" : "sent") }),
  { calls: 12, sends: 13, runs: 2, checked: 12, sent: 12, quota: 988 },
  "잠깐 막힌 발송은 멈췄다가 다음 배치에서 이어 보낸다",
);
same(
  await notify({ ...quick, quota: 1000, outcome: (nth) => (nth === 4 ? "rejected" : "sent") }),
  { calls: 12, sends: 12, runs: 1, checked: 12, sent: 11, quota: 988 },
  "받을 수 없는 메시지는 다시 보내지 않는다",
);
for (const [billed, left] of [[false, 100], [true, 88]] as const) {
  same(
    await notify({ ...quick, quota: 100, outage: { billed } }),
    { calls: 12, sends: 0, runs: 1, checked: 0, sent: 0, quota: left },
    `실패한 판정은 남겨 두고, 과금되지 않은 호출만 한도에 돌려준다 (과금 ${billed})`,
  );
}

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

// The rest replaces fetch and the environment, so nothing here can reach a real project.
process.env.NEXT_PUBLIC_SUPABASE_URL = "http://supabase.test";
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "test-anon";
const { assertNotEmpty } = await import("../src/lib/sync/run");
const { proxy } = await import("../src/proxy");
const { sessionOptions } = await import("../src/lib/supabase/session");
const { createServerClient } = await import("@supabase/ssr");
const { NextRequest } = await import("next/server");
const realFetch = globalThis.fetch;
const { warn, error: logError } = console;

const accepts = (items: unknown[], totalCount: number, page: number) => {
  try {
    assertNotEmpty({ items, totalCount }, page);
    return true;
  } catch {
    return false;
  }
};
same(
  [accepts([], 0, 1), accepts([], 250, 3), accepts([1], 250, 3), accepts([], 250, 4)],
  [false, false, true, true],
  "빈 응답은 실패로 보되, 목록이 줄어 마지막 쪽을 넘긴 것은 정상이다",
);

// What the proxy does to a member's cookie when the auth server is in trouble.
const b64 = (v: unknown) => Buffer.from(JSON.stringify(v)).toString("base64url");
const memberCookie = (exp: number) => {
  const access_token = [{ alg: "ES256", kid: "k", typ: "JWT" }, { sub: "u1", exp }, "signature"].map(b64).join(".");
  const session = { access_token, refresh_token: "r", expires_at: exp, expires_in: 3600, token_type: "bearer", user: { id: "u1" } };
  return `sb-supabase-auth-token=base64-${b64(session)}`;
};
const visit = async (cookie: string, status: number) => {
  const asked: string[] = [];
  globalThis.fetch = async (input) => {
    asked.push(new URL(String(input)).pathname);
    return Response.json({ message: "test" }, { status });
  };
  console.warn = console.error = () => {};
  const res = await proxy(new NextRequest("https://x.test/", { headers: { cookie, "sec-fetch-dest": "document" } }));
  Object.assign(console, { warn, error: logError });
  return [asked, res.headers.getSetCookie().length];
};
same(await visit("", 200), [[], 0], "처음 온 방문자에게 세션을 만들지 않는다");
for (const status of [409, 429, 503]) {
  same(await visit(memberCookie(1), status), [["/auth/v1/token"], 0], `갱신이 ${status}로 실패하면 한 번만 묻고 회원 쿠키를 그대로 둔다`);
}
same(
  await visit(memberCookie(9_999_999_999), 500),
  [["/auth/v1/.well-known/jwks.json"], 0],
  "인증 서버 오류에도 회원 쿠키를 그대로 둔다",
);

// Signing in within a request whose refresh has just failed.
const jar = new Map([memberCookie(1).split("=", 2) as [string, string]]);
globalThis.fetch = async (input) => {
  const refresh = String(input).includes("grant_type=refresh_token");
  const user = { id: "u2", aud: "authenticated", app_metadata: {}, user_metadata: {}, created_at: "" };
  return refresh
    ? Response.json({ message: "test" }, { status: 409 })
    : Response.json({ access_token: "new", refresh_token: "new", expires_in: 3600, token_type: "bearer", user });
};
const signingIn = createServerClient(
  "http://supabase.test",
  "test-anon",
  sessionOptions({
    getAll: () => [...jar].map(([name, value]) => ({ name, value })),
    setAll: (set) => set.forEach(({ name, value }) => (value === "" ? jar.delete(name) : jar.set(name, value))),
  }),
);
console.error = () => {};
await signingIn.auth.getSession();
await signingIn.auth.signInWithPassword({ email: "a@b.kr", password: "secret" });
Object.assign(console, { error: logError });
same(
  JSON.parse(Buffer.from([...jar.values()].join("").replace("base64-", ""), "base64url").toString()).user.id,
  "u2",
  "갱신에 실패한 요청에서도 새 로그인은 저장한다",
);

// The verdict stream as the browser reads it. `hold` keeps the connection open after the last part.
const VERDICT = JSON.stringify(ELIGIBLE);
const stream = async (
  parts: string[],
  { status = 200, hold = false, timeoutMs = 1000, signal = new AbortController().signal } = {},
) => {
  globalThis.fetch = async (_input, init) => {
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        for (const part of parts) controller.enqueue(new TextEncoder().encode(part));
        if (!hold) controller.close();
        init?.signal?.addEventListener("abort", () => controller.error(new Error("aborted")));
      },
    });
    return new Response(body, { status });
  };
  const got: string[] = [];
  const { failedIds, note } = await requestVerdicts(["a", "b"], signal, (id) => got.push(id), timeoutMs);
  return [got, failedIds, note?.split(" ", 2).join(" ") ?? null];
};
const line = (id: string, extra = "") => `{"t":"v","id":"${id}","v":${VERDICT}${extra}}\n`;
const DONE = '{"t":"done"}\n';
same(
  await stream([line("a").slice(0, 20), line("a").slice(20) + line("b"), DONE]),
  [["a", "b"], [], null],
  "판정 스트림은 중간에 잘려 와도 이어 읽는다",
);
same(await stream([line("a"), line("b", ',"failed":true'), DONE]), [["a"], ["b"], null], "실패한 판정은 다시 시도할 수 있다");
same(await stream([line("a")]), [["a"], ["b"], "연결이 끊겨"], "끊긴 연결은 남은 공고를 다시 시도하게 한다");
same(await stream([line("a")], { hold: true, timeoutMs: 20 }), [["a"], ["b"], "판정이 오래"], "응답이 멈추면 기다리지 않는다");
same(await stream(['{"error":"서버 오류"}'], { status: 500 }), [[], ["a", "b"], "서버 오류"], "서버가 거절하면 모두 다시 시도할 수 있다");
same(
  await stream([line("a"), '{"t":"limit","count":1,"checked":true}\n', DONE]),
  [["a"], [], "오늘 AI"],
  "하루 한도에 걸린 공고는 다시 시도하라고 하지 않는다",
);
same(
  await stream([line("a"), '{"t":"limit","count":1,"checked":false}\n', DONE]),
  [["a"], ["b"], "판정 한도를"],
  "한도를 확인하지 못했으면 다시 시도할 수 있다",
);
const left = new AbortController();
setTimeout(() => left.abort(), 20);
check(
  await stream([line("a")], { hold: true, signal: left.signal }).then(() => false, () => true),
  "화면을 떠나면 실패로 표시하지 않고 멈춘다",
);
globalThis.fetch = realFetch;

for (const label of failed) console.log(`  ✗ ${label}`);
console.log(`\n${passed}/${passed + failed.length} 통과`);
process.exit(failed.length ? 1 : 0);
