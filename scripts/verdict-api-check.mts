import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { chromium, type BrowserContext, type Page } from "playwright";

const base = process.env.BASE_URL ?? "http://localhost:3000";
const stateDir = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../node_modules/.cache/gongoday",
);

const env = Object.fromEntries(
  fs
    .readFileSync(path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../.env.local"), "utf8")
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith("#") && l.includes("="))
    .map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1)]),
);

const pass: string[] = [];
const fail: string[] = [];
const check = (ok: boolean, label: string, detail = "") =>
  (ok ? pass : fail).push(`${label}${detail ? ` — ${detail}` : ""}`);

type Decided = {
  verdict: "eligible" | "unclear" | "ineligible";
  decided_by: "code" | "ai";
  reason: string | null;
  quote: string | null;
  quote_verified: boolean;
  blockers: string[];
};
type ApiBody = {
  verdicts: Record<string, Decided>;
  stats: { requested: number; cached: number; gate_blocked: number; ai_called: number; ai_failed: number; save_error: string | null };
};

const browser = await chromium.launch();
fs.mkdirSync(stateDir, { recursive: true });

const file = path.join(stateDir, "verdict.json");
const context: BrowserContext = await browser.newContext({
  viewport: { width: 1000, height: 1400 },
  storageState: fs.existsSync(file) ? file : undefined,
});
const page: Page = await context.newPage();

const stable = (v: unknown): string =>
  JSON.stringify(v, (_k, val) =>
    val !== null && typeof val === "object" && !Array.isArray(val)
      ? Object.fromEntries(Object.entries(val as Record<string, unknown>).sort(([a], [b]) => (a < b ? -1 : 1)))
      : val,
  );

const BADGE = /신청 가능|확인 \d+개|조건 미기재|아님/;

const badgeScore = (badge: string) =>
  badge === "신청 가능" ? 5
  : badge === "확인 1개" ? 4
  : /^확인 \d+개$/.test(badge) ? 3
  : badge === "조건 미기재" ? 2
  : badge === "아님" ? 1
  : 0;

async function judge(policyIds: string[]): Promise<ApiBody> {
  const res = await context.request.post(`${base}/api/verdicts`, { data: { policyIds } });
  const verdicts: ApiBody["verdicts"] = {};
  let stats: ApiBody["stats"] | null = null;

  for (const line of (await res.text()).split("\n")) {
    if (line === "") continue;
    const msg = JSON.parse(line) as
      | { t: "v"; id: string; v: Decided }
      | { t: "done"; stats: ApiBody["stats"] };
    if (msg.t === "v") verdicts[msg.id] = msg.v;
    else stats = msg.stats;
  }

  if (stats === null) throw new Error(`판정 스트림이 done 없이 끝났다: ${res.status()}`);
  return { verdicts, stats };
}

const chip = async (group: string, label: string) => {
  const box = page
    .getByRole("group", { name: group })
    .locator("label")
    .filter({ hasText: new RegExp(`^${label}$`) })
    .first();
  if (await box.locator("input").isChecked()) return;
  await box.click();
};

async function saveProfile(): Promise<void> {
  await page.getByRole("button", { name: /^저장$/ }).click();
  await page.waitForURL(`${base}/`, { timeout: 20000 });
}

async function waitForJudged(): Promise<void> {
  await page.waitForTimeout(700);
  await page
    .locator("article span.animate-pulse")
    .first()
    .waitFor({ state: "detached", timeout: 60000 });
  await page.getByText("판정 중…").waitFor({ state: "detached", timeout: 60000 });
}

async function resetVerdicts(policyIds: string[]): Promise<void> {
  const key = env.SUPABASE_SERVICE_ROLE_KEY;
  const res = await fetch(
    `${env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/verdicts?policy_id=in.(${policyIds.join(",")})`,
    { method: "DELETE", headers: { apikey: key, Authorization: `Bearer ${key}` } },
  );
  if (!res.ok) throw new Error(`판정 캐시 초기화 실패: ${res.status} ${await res.text()}`);
}

await page.goto(`${base}/profile`, { waitUntil: "networkidle" });
await page.getByLabel("생년").selectOption("1998");
await page.getByLabel("시도").selectOption("11");
await page.getByLabel("시군구").selectOption("동대문구");
await chip("개인 상황", "근로자/직장인");
await chip("가구 상황", "1인가구");
await saveProfile();

const kids = await fetch(
  `${env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/policies?select=id,title,age_min,age_max&age_max=lt.15&age_max=gt.0&limit=3`,
  { headers: { apikey: env.NEXT_PUBLIC_SUPABASE_ANON_KEY, Authorization: `Bearer ${env.NEXT_PUBLIC_SUPABASE_ANON_KEY}` } },
).then((r) => r.json() as Promise<{ id: string; title: string; age_max: number }[]>);

await page.goto(base, { waitUntil: "networkidle" });
const ids = await page.locator('article a[href^="/policies/"]').evaluateAll((els) =>
  els.map((e) => (e as HTMLAnchorElement).getAttribute("href")!.replace("/policies/", "")),
);
check(ids.length === 10, "목록 첫 페이지가 10건", `${ids.length}건`);

await waitForJudged();
await resetVerdicts([...kids.map((k) => k.id), ...ids]);

const gated = await judge(kids.map((k) => k.id));
check(
  Object.values(gated.verdicts).every((v) => v.verdict === "ineligible" && v.decided_by === "code"),
  `나이가 어긋나는 ${kids.length}건은 코드로 '아님' 확정`,
  Object.values(gated.verdicts).map((v) => `${v.verdict}/${v.decided_by}`).join(" "),
);
check(gated.stats.ai_called === 0, "게이트에서 걸린 건은 AI를 부르지 않는다", `ai_called=${gated.stats.ai_called}`);

check(
  Object.values(gated.verdicts).every((v) => v.blockers.length > 0 && v.blockers.some((b) => b.includes("세"))),
  "'아님'에 나이 범위와 입력 나이가 적힌 blockers가 붙는다",
  Object.values(gated.verdicts)[0]?.blockers.join(" / "),
);

const first = await judge(ids);
check(
  Object.keys(first.verdicts).length === ids.length,
  "요청한 전건에 판정이 돌아온다",
  `${Object.keys(first.verdicts).length}/${ids.length}`,
);
check(first.stats.save_error === null, "판정이 verdicts에 저장된다", first.stats.save_error ?? "");
check(
  first.stats.ai_called > 0,
  "게이트를 통과한 건은 실제로 AI가 판정한다",
  `ai_called=${first.stats.ai_called} · ai_failed=${first.stats.ai_failed} · gate=${first.stats.gate_blocked} · cached=${first.stats.cached}`,
);
check(first.stats.ai_failed === 0, "AI 호출 실패 0건", `ai_failed=${first.stats.ai_failed}`);

const aiOnes = Object.values(first.verdicts).filter((v) => v.decided_by === "ai");
check(
  aiOnes.every((v) => (v.reason ?? "").length > 0),
  "AI 판정에는 이유 한 문장이 붙는다",
);
check(
  aiOnes.filter((v) => v.quote_verified).length > 0,
  "인용 검증을 통과한 근거 문장이 있다",
  `${aiOnes.filter((v) => v.quote_verified).length}/${aiOnes.length}`,
);

const second = await judge(ids);
check(second.stats.ai_called === 0, "같은 프로필로 두 번째 판정 → AI 호출 0건", `ai_called=${second.stats.ai_called}`);
check(second.stats.cached === ids.length, "전건이 캐시에서 나온다", `cached=${second.stats.cached}/${ids.length}`);
check(stable(second.verdicts) === stable(first.verdicts), "캐시된 판정이 처음 판정과 같다");

await page.goto(`${base}/profile`, { waitUntil: "networkidle" });
await page.getByLabel("생년").selectOption("1975");
await saveProfile();
const changed = await judge(ids.slice(0, 3));
check(changed.stats.cached === 0, "프로필을 고치면 캐시가 안 잡힌다", `cached=${changed.stats.cached}`);

await page.goto(`${base}/profile`, { waitUntil: "networkidle" });
await page.getByLabel("생년").selectOption("1998");
await saveProfile();

await page.goto(base, { waitUntil: "networkidle" });
const badgesBefore = await page
  .locator("article")
  .evaluateAll(
    (els, src) => els.filter((el) => new RegExp(src).test(el.textContent ?? "")).length,
    BADGE.source,
  );
check(
  badgesBefore === ids.length,
  "저장된 판정이 목록 조회만으로 배지에 함께 나온다",
  `${badgesBefore}/${ids.length}건`,
);

await waitForJudged();

const cards = await page.locator("article").evaluateAll(
  (els, src) =>
    els.map((el) => {
      const text = el.textContent ?? "";
      const href = el.querySelector('a[href^="/policies/"]')?.getAttribute("href") ?? "";
      return { id: href.replace("/policies/", ""), badge: new RegExp(src).exec(text)?.[0] ?? "", text };
    }),
  BADGE.source,
);
check(
  cards.length === 10 && cards.every((c) => c.badge !== ""),
  "10건 전부에 배지가 붙는다",
  cards.map((c) => c.badge).join(" "),
);

const order = cards.map((c) => badgeScore(c.badge));
check(
  order.every((v, i) => i === 0 || order[i - 1] >= v),
  "점수가 높은 것부터 정렬된다 (5 → 1)",
  cards.map((c) => c.badge).join(" "),
);

const onScreen = await judge(ids);
const rejected = cards.filter((c) => c.badge === "아님");
const rejectedIds = Object.entries(onScreen.verdicts).filter(([, v]) => v.verdict === "ineligible");
check(
  rejected.length === rejectedIds.length,
  "'아님'으로 판정된 정책이 목록에서 사라지지 않는다",
  `화면 ${rejected.length}건 / 판정 ${rejectedIds.length}건`,
);

await page.goto(`${base}/?view=list`, { waitUntil: "networkidle" });
const listCards = await page.locator("article").evaluateAll((els) =>
  els.map((el) => ({
    id: el.querySelector('a[href^="/policies/"]')?.getAttribute("href")?.replace("/policies/", "") ?? "",
    text: el.textContent ?? "",
  })),
);

const collapse = (s: string) => s.replace(/\s+/g, " ").trim();
const why = (id: string) => {
  const v = onScreen.verdicts[id];
  return [v.reason ?? "", ...v.blockers].filter((s) => s.length > 0);
};
const rejectedInList = listCards.filter((c) => rejected.some((r) => r.id === c.id));
check(
  rejectedInList.length === rejected.length &&
    rejectedInList.every(
      (c) => why(c.id).length > 0 && why(c.id).every((s) => collapse(c.text).includes(collapse(s))),
    ),
  "'아님' 카드에 왜 아닌지가 적혀 있다 (목록 뷰 · blockers·이유 전부 노출)",
  rejectedInList.map((c) => why(c.id).join(" / ")).join(" ‖ ").slice(0, 200),
);
check(
  (await page.getByText("· 코드").count()) + (await page.getByText("· AI").count()) === 10,
  "배지에 코드/AI 구분이 표시된다",
);

await context.storageState({ path: file });
await browser.close();

console.log(`\n통과 ${pass.length} / 실패 ${fail.length}\n`);
for (const p of pass) console.log(`  ✅ ${p}`);
for (const f of fail) console.log(`  ❌ ${f}`);
process.exit(fail.length === 0 ? 0 : 1);
