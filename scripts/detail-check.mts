import { chromium, type Page } from "playwright";

import { normalizeProfile } from "../src/lib/profile/normalize";
import { locateQuote, normalize } from "../src/lib/verdict/normalize";
import { buildSourceText, sourceSections, type PolicySourceFields } from "../src/lib/verdict/prompt";
import { profileSignature } from "../src/lib/verdict/signature";
import { env } from "./env.mjs";
import { removeMembers, signInAsNewMember } from "./member.mjs";

const base = process.env.BASE_URL ?? "http://localhost:3000";

const pass: string[] = [];
const fail: string[] = [];
const check = (ok: boolean, label: string, detail = "") =>
  (ok ? pass : fail).push(`${label}${detail ? ` — ${detail}` : ""}`);

const SOURCE_COLUMNS =
  "id,title,summary,org_name,eligibility_text,criteria_text,support_text,income_text,etc_text," +
  "apply_period,biz_period_etc,apply_method_text";

type Row = PolicySourceFields & { id: string; apply_method_text: string | null };

const anon = { apikey: env.NEXT_PUBLIC_SUPABASE_ANON_KEY, Authorization: `Bearer ${env.NEXT_PUBLIC_SUPABASE_ANON_KEY}` };
const admin = { apikey: env.SUPABASE_SERVICE_ROLE_KEY, Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}` };

const get = async <T,>(pathAndQuery: string, headers: Record<string, string>): Promise<T> => {
  const res = await fetch(`${env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/${pathAndQuery}`, { headers });
  if (!res.ok) throw new Error(`${res.status} ${await res.text()}`);
  return (await res.json()) as T;
};

const collapse = (s: string) => normalize(s).text;

const verified = await get<{ policy_id: string; quote: string }[]>(
  "verdicts?select=policy_id,quote&quote_verified=is.true",
  admin,
);

const policyIds = [...new Set(verified.map((v) => v.policy_id))];
const policies = new Map<string, Row>();
for (let i = 0; i < policyIds.length; i += 100) {
  const chunk = policyIds.slice(i, i + 100);
  const rows = await get<Row[]>(`policies?select=${SOURCE_COLUMNS}&id=in.(${chunk.join(",")})`, anon);
  for (const r of rows) policies.set(r.id, r);
}

type Case = { policyId: string; quote: string; sourceText: string; start: number; end: number };
const located: Case[] = [];
const broken: string[] = [];

for (const v of verified) {
  const policy = policies.get(v.policy_id);
  if (!policy) {
    broken.push(`${v.policy_id.slice(0, 8)} 정책 행이 없다`);
    continue;
  }
  const sourceText = buildSourceText(policy);
  const range = locateQuote(sourceText, v.quote);
  if (range === null) {
    broken.push(`${v.policy_id.slice(0, 8)} 구간 없음`);
    continue;
  }
  if (collapse(sourceText.slice(range.start, range.end)) !== collapse(v.quote)) {
    broken.push(`${v.policy_id.slice(0, 8)} 구간이 인용문과 다르다`);
    continue;
  }
  located.push({ policyId: v.policy_id, quote: v.quote, sourceText, ...range });
}

check(
  verified.length > 0,
  "검증을 통과한 판정이 저장돼 있다 (없으면 이 검사는 의미가 없다)",
  `${verified.length}건`,
);
check(
  broken.length === 0,
  "검증 통과분 전량에서 하이라이트 구간이 인용문과 정확히 일치한다",
  broken.length === 0 ? `${located.length}건 전부` : broken.join(" / "),
);

const withNewline = located.filter((c) => c.sourceText.indexOf(c.quote) < 0);
check(
  withNewline.every(
    (c) =>
      c.sourceText.slice(c.start, c.end) !== c.quote &&
      collapse(c.sourceText.slice(c.start, c.end)) === collapse(c.quote),
  ),
  "원문 그대로는 못 찾는 인용문도 원본 구간이 정확하다 (§5.4 인덱스 맵)",
  `${withNewline.length}/${located.length}건`,
);

const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 1000, height: 1400 } });
const page: Page = await context.newPage();

// The same conditions as verdict-api-check, so this reads the verdicts that it left in the cache.
await signInAsNewMember(page, base);
await page.getByLabel("생년").selectOption("1998");
await page.getByLabel("시도").selectOption("11");
await page.getByLabel("시군구").selectOption("동대문구");
await page.locator("label", { hasText: "근로자/직장인" }).click();
await page.locator("label", { hasText: /^1인가구$/ }).click();
await page.getByRole("button", { name: /^저장$/ }).click();
await page.waitForURL(`${base}/`, { timeout: 20_000 });

await page.waitForTimeout(700);
await page
  .locator("article span.animate-pulse")
  .first()
  .waitFor({ state: "detached", timeout: 60_000 });

const listed = await page
  .locator('article a[href^="/policies/"]')
  .evaluateAll((els) => els.map((el) => el.getAttribute("href")!.replace("/policies/", "")));
const signature = profileSignature(
  normalizeProfile({
    birth_year: 1998,
    region_sido: "11",
    region_sigungu: "동대문구",
    situations: ["JA0326"],
    household: ["JA0404"],
  }),
);
const quoted = (
  await get<{ policy_id: string; quote: string }[]>(
    `verdicts?select=policy_id,quote&quote_verified=is.true&profile_signature=eq.${encodeURIComponent(signature)}` +
      `&policy_id=in.(${listed.join(",")})`,
    admin,
  )
).map((v) => ({ id: v.policy_id, quote: v.quote }));
check(quoted.length > 0, "목록에 검증 통과 인용문이 있는 판정이 있다", `${quoted.length}건`);

const mine = quoted
  .map((c) => ({ ...c, hit: located.find((l) => l.policyId === c.id) }))
  .filter((c) => c.hit !== undefined);
const target = mine.find((c) => c.hit!.sourceText.indexOf(c.hit!.quote) < 0) ?? mine[0];
check(target !== undefined, "화면에서 확인할 판정을 고를 수 있다");

if (target !== undefined) {
  const spansNewline = target.hit!.sourceText.indexOf(target.hit!.quote) < 0;
  await page.goto(`${base}/policies/${target.id}`, { waitUntil: "networkidle" });

  const evidence = page.locator("#evidence");
  const guide = page.locator("#guide");
  const marks = evidence.locator("mark");

  check((await marks.count()) === 1, "판정 근거 블록에 하이라이트가 하나 있다", `${await marks.count()}개`);
  check(
    collapse(await marks.first().innerText()) === collapse(target.quote),
    `하이라이트가 인용문과 정확히 같다${spansNewline ? " (개행이 낀 문장)" : ""}`,
    (await marks.first().innerText()).slice(0, 60).replace(/\n/g, "⏎"),
  );
  check((await guide.locator("mark").count()) === 0, "신청 안내 블록은 하이라이트 대상이 아니다");

  const applyText = policies.get(target.id)?.apply_method_text;
  const evidenceText = collapse(await evidence.innerText());
  check(
    applyText === null || applyText === undefined || !evidenceText.includes(collapse(applyText)),
    "신청방법 텍스트는 판정 근거 원문에 들어가지 않는다",
    applyText ? collapse(applyText).slice(0, 40) : "(신청방법 없음)",
  );
  const policyRow = policies.get(target.id);
  const sections = policyRow ? sourceSections(policyRow) : [];
  check(
    sections.length > 0 && sections.every((s) => evidenceText.includes(collapse(s.body))),
    "근거 블록이 buildSourceText가 조립한 본문을 조각째 그대로 담는다",
    `${sections.length}개 필드`,
  );

  const newlineCase = mine.find((c) => innerNewline(c.hit!.sourceText) >= 0);
  if (newlineCase === undefined) {
    check(false, "개행이 낀 인용문을 만들 원문이 있다");
  } else {
    const st = newlineCase.hit!.sourceText;
    const at = innerNewline(st);
    const fixture = collapse(st.slice(Math.max(0, at - 20), Math.min(st.length, at + 20)));

    const rows = await get<{ id: string; quote: string }[]>(
      `verdicts?select=id,quote&policy_id=eq.${newlineCase.id}&quote_verified=is.true`,
      admin,
    );
    const patchOne = async (id: string, quote: string) => {
      const res = await fetch(`${env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/verdicts?id=eq.${id}`, {
        method: "PATCH",
        headers: { ...admin, "Content-Type": "application/json" },
        body: JSON.stringify({ quote }),
      });
      if (!res.ok) throw new Error(`${res.status} ${await res.text()}`);
    };

    const patchAll = (quote: string) => Promise.all(rows.map((r) => patchOne(r.id, quote)));
    const restoreAll = () => Promise.all(rows.map((r) => patchOne(r.id, r.quote)));

    check(st.indexOf(fixture) < 0, "만든 인용문은 원문 그대로는 찾을 수 없다 (개행이 끼어 있다)");
    await patchAll(fixture);
    await page.goto(`${base}/policies/${newlineCase.id}`, { waitUntil: "networkidle" });

    const mark = page.locator("#evidence mark");
    const marked = (await mark.count()) === 1 ? await mark.first().textContent() : null;
    check(
      marked !== null && collapse(marked) === fixture,
      "개행이 낀 인용문도 화면에서 정확히 하이라이트된다",
      (marked ?? "(없음)").replace(/\n/g, "⏎").slice(0, 60),
    );
    check(
      marked !== null && /\n/.test(marked),
      "하이라이트 구간이 개행을 품는다 — 정규화 공간이 아니라 원본 구간을 칠했다",
    );
    await restoreAll();
  }

  const scrapOn = page.getByRole("button", { name: /스크랩 해제/ });
  const scrapOff = page.getByRole("button", { name: /^스크랩$/ });
  const settle = 15_000;

  if ((await scrapOn.count()) > 0) {
    await scrapOn.click();
    await scrapOff.waitFor({ timeout: settle });
  }

  await scrapOff.click();
  await scrapOn.waitFor({ timeout: settle }).then(
    () => check(true, "스크랩 버튼이 상태를 바꾼다", "스크랩 → 스크랩 해제"),
    () => check(false, "스크랩 버튼이 상태를 바꾼다"),
  );

  await page.reload({ waitUntil: "networkidle" });
  check((await scrapOn.count()) === 1, "새로고침해도 스크랩 상태가 남는다");

  await scrapOn.click();
  await scrapOff.waitFor({ timeout: settle }).then(
    () => check(true, "스크랩을 해제할 수 있다"),
    () => check(false, "스크랩을 해제할 수 있다"),
  );
  await page.reload({ waitUntil: "networkidle" });
  check((await scrapOff.count()) === 1, "해제도 저장된다 (새로고침 후에도 꺼져 있다)");
}

const missing = await page.goto(`${base}/policies/00000000-0000-4000-8000-000000000000`);
check(missing?.status() === 404, "없는 정책은 404", String(missing?.status()));

const malformed = await page.goto(`${base}/policies/not-a-uuid`);
check(malformed?.status() === 404, "uuid가 아닌 주소도 404 (조회 오류로 새지 않는다)", String(malformed?.status()));

const fresh = await browser.newContext({ viewport: { width: 1000, height: 1000 } });
const freshPage = await fresh.newPage();
const anonRes = await freshPage.goto(`${base}/policies/${policyIds[0]}`, { waitUntil: "networkidle" });
check(anonRes?.status() === 200, "판정 이력이 없는 방문자도 상세를 볼 수 있다", String(anonRes?.status()));
check(
  (await freshPage.getByText("내 조건을 입력하면 신청할 수 있는지 판정합니다").count()) === 1,
  "조건이 없는 방문자에게 판정받는 방법을 알려준다",
);
check(
  (await freshPage.locator("#evidence").innerText()).length > 50,
  "판정이 없어도 원문 블록은 채워져 있다",
);

await browser.close();
await removeMembers();

function innerNewline(text: string, pad = 20): number {
  for (let i = 1; i < text.length - 1; i++) {
    if (text[i] !== "\n") continue;
    const window = text.slice(Math.max(0, i - pad), Math.min(text.length, i + pad));
    if (/[[\]]|\n\s*\n/.test(window)) continue;
    return i;
  }
  return -1;
}

console.log(`\n통과 ${pass.length} / 실패 ${fail.length}\n`);
for (const p of pass) console.log(`  ✅ ${p}`);
for (const f of fail) console.log(`  ❌ ${f}`);
process.exit(fail.length === 0 ? 0 : 1);
