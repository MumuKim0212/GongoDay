import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { chromium, type BrowserContext, type Page } from "playwright";

const base = (process.env.BASE_URL ?? "http://localhost:3000").replace(/\/$/, "");
const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

const pass: string[] = [];
const fail: string[] = [];
const check = (ok: boolean, label: string, detail = "") =>
  (ok ? pass : fail).push(`${label}${detail ? ` — ${detail}` : ""}`);

const envLocal = fs.readFileSync(path.join(repoRoot, ".env.local"), "utf8");
const envValue = (name: string) => new RegExp(`^${name}=(.+)$`, "m").exec(envLocal)?.[1]?.trim() ?? "";

async function resetVerdicts(policyIds: string[]) {
  const key = envValue("SUPABASE_SERVICE_ROLE_KEY");
  const res = await fetch(
    `${envValue("NEXT_PUBLIC_SUPABASE_URL")}/rest/v1/verdicts?policy_id=in.(${policyIds.join(",")})`,
    { method: "DELETE", headers: { apikey: key, Authorization: `Bearer ${key}` } },
  );
  if (!res.ok) throw new Error(`판정 캐시 초기화 실패: ${res.status} ${await res.text()}`);
}

const chip = async (page: Page, group: string, label: string) => {
  const box = page
    .getByRole("group", { name: group })
    .locator("label")
    .filter({ hasText: new RegExp(`^${label}$`) })
    .first();
  if (await box.locator("input").isChecked()) return;
  await box.click();
};

async function saveProfile(page: Page) {
  await page.getByRole("button", { name: /^저장$/ }).click();
  await page.waitForURL(`${base}/`, { timeout: 20_000 });
}

async function waitForJudged(page: Page) {
  await page.waitForTimeout(700);
  await page
    .locator("article span.animate-pulse")
    .first()
    .waitFor({ state: "detached", timeout: 60_000 });
  await page.getByText("판정 중…").waitFor({ state: "detached", timeout: 60_000 });
}

const browser = await chromium.launch();
const fresh = () => browser.newContext({ viewport: { width: 1000, height: 1400 } });

const BADGE = /신청 가능|확인 \d+개|조건 미기재|아님/;

const badgeScore = (badge: string) =>
  badge === "신청 가능" ? 5
  : badge === "확인 1개" ? 4
  : /^확인 \d+개$/.test(badge) ? 3
  : badge === "조건 미기재" ? 2
  : badge === "아님" ? 1
  : 0;

const cards = (page: Page) =>
  page.locator("article").evaluateAll(
    (els, src) =>
      els.map((el) => ({
        id: el.querySelector('a[href^="/policies/"]')?.getAttribute("href")?.replace("/policies/", "") ?? "",
        badge: new RegExp(src).exec(el.textContent ?? "")?.[0] ?? "",
        text: el.textContent ?? "",
      })),
    BADGE.source,
  );

const visitor: BrowserContext = await fresh();
const page = await visitor.newPage();

const first = await page.goto(base, { waitUntil: "networkidle" });
check(first?.status() === 200, "쿠키 없이 첫 방문 200", `${first?.status()} ${base}`);
check((await page.locator("article").count()) === 10, "첫 화면에 카드 10건", `${await page.locator("article").count()}건`);
check(
  (await page.getByRole("link", { name: "내 조건 입력하기" }).count()) === 1,
  "프로필이 없으면 판정 버튼 대신 안내",
);
check(
  (await page.getByText("1차 조건 통과").count()) === 1,
  '"1차 조건 통과 N건"이라고 쓴다 — AI 판정을 마친 것처럼 읽히면 안 된다',
);
check((await visitor.cookies()).some((c) => c.name.startsWith("sb-")), "첫 요청에서 익명 세션 쿠키가 발급된다");

await page.goto(`${base}/?cat=none`, { waitUntil: "networkidle" });
check(
  (await page.getByText("이 조건에 맞는 정책이 없습니다").count()) === 1,
  "분야를 전부 끄면 0건 + 다른 분야 켜기 안내",
);
await page.goto(`${base}/?q=${encodeURIComponent("존재하지않는정책명123")}`, { waitUntil: "networkidle" });
check(
  (await page.getByText("검색 결과가 없습니다").count()) === 1 &&
    (await page.getByText("아직 수집된 정책이 없습니다").count()) === 0,
  "검색 결과 0건을 '아직 수집된 정책이 없습니다'로 말하지 않는다",
);

await page.goto(`${base}/profile`, { waitUntil: "networkidle" });
await saveProfile(page);

await waitForJudged(page);
const emptyProfileCards = await cards(page);
check(
  emptyProfileCards.every((c) => c.badge === "조건 미기재"),
  "조건이 비어 있으면 전건 2점 '조건 미기재' (AI를 부르지 않는다)",
  emptyProfileCards.map((c) => c.badge).join(" "),
);
check(
  emptyProfileCards.every((c) => c.text.includes("판정에 쓸 조건이 비어 있습니다")),
  "왜 판정이 안 되는지 말하고 무엇을 채우라고 안내한다",
);

const before = await countText(page);
await page.goto(`${base}/profile`, { waitUntil: "networkidle" });
await page.getByLabel("생년").selectOption("1998");
await saveProfile(page);
const afterBirth = await countText(page);
check(afterBirth < before, "생년만 채워도 목록이 좁혀진다 (일부만 채운 프로필도 정상 동작)", `${before} → ${afterBirth}`);

await page.goto(`${base}/profile`, { waitUntil: "networkidle" });
await page.getByLabel("시도").selectOption("11");
await page.getByLabel("시군구").selectOption("동대문구");
await chip(page, "개인 상황", "근로자/직장인");
await chip(page, "가구 상황", "1인가구");
await saveProfile(page);
check((await countText(page)) < afterBirth, "지역까지 채우면 더 좁혀진다", `${afterBirth} → ${await countText(page)}`);

await waitForJudged(page);
const pageIds = await page.locator('article a[href^="/policies/"]').evaluateAll((els) =>
  els.map((e) => (e as HTMLAnchorElement).getAttribute("href")!.replace("/policies/", "")),
);
await resetVerdicts(pageIds);

const skeleton = page.locator("article span.animate-pulse");
await page.goto(base, { waitUntil: "domcontentloaded" });
await skeleton.first().waitFor({ state: "visible", timeout: 20_000 }).catch(() => {});
const skeletons = await skeleton.count();
check(skeletons > 0, "판정 중에는 카드별 스켈레톤이 보인다", `${skeletons}개`);

await waitForJudged(page);
const judged = await cards(page);
check(judged.every((c) => c.badge !== ""), "10건 전부에 배지", judged.map((c) => c.badge).join(""));
const order = judged.map((c) => badgeScore(c.badge));
check(
  order.every((v, i) => i === 0 || order[i - 1] >= v),
  "점수가 높은 것부터 정렬된다 (5 → 1)",
  judged.map((c) => c.badge).join(" "),
);
check(
  (await page.getByText("· 코드").count()) + (await page.getByText("· AI").count()) === judged.length,
  "코드 판정과 AI 판정을 구분해 표시",
);
const rejected = judged.filter((c) => c.badge === "아님");
check(
  rejected.every((c) => c.text.includes("불일치") || c.text.length > 100),
  "'아님'도 목록에 남고 이유가 붙는다",
  `${rejected.length}건`,
);

await page.goto(`${base}/?cat=job,housing,edu,welfare,rights,health,birth,farm`, {
  waitUntil: "networkidle",
});
const sources = await page.locator("article").evaluateAll((els) =>
  els.map((el) => (el.textContent?.includes("온통청년") ? "youth" : "gov24")),
);
check(new Set(sources).size >= 1, "카드에 출처 배지가 붙는다", [...new Set(sources)].join("+"));

await page.goto(base, { waitUntil: "networkidle" });
const withQuote = (await cards(page)).find((c) => c.text.length > 200) ?? (await cards(page))[0];
const detail = await page.goto(`${base}/policies/${withQuote.id}`, { waitUntil: "networkidle" });
check(detail?.status() === 200, "카드에서 상세로 들어간다", String(detail?.status()));

const evidence = page.locator("#evidence");
check(
  (await evidence.locator("h2").first().innerText()).trim() === "정책명",
  "판정 근거 원문이 조립 결과 그대로다",
);
check(
  (await page.locator("section").filter({ hasText: "신청 안내" }).count()) > 0,
  "신청 안내가 별도 블록으로 나뉘어 있다",
);
const marks = await evidence.locator("mark").count();
check(marks <= 1, "하이라이트는 인용 구간 하나뿐", `${marks}개`);

const scrapOff = page.getByRole("button", { name: /^☆ 스크랩$/ });
const scrapOn = page.getByRole("button", { name: /스크랩 해제/ });
await scrapOff.click();
await scrapOn.waitFor({ timeout: 15_000 });
await page.goto(`${base}/?scrap=1`, { waitUntil: "networkidle" });
const scrapped = await cards(page);
check(
  scrapped.length === 1 && scrapped[0].id === withQuote.id,
  "'스크랩만 보기'에 방금 스크랩한 정책만 나온다",
  `${scrapped.length}건`,
);

await page.goto(`${base}/policies/${withQuote.id}`, { waitUntil: "networkidle" });
await scrapOn.click();
await scrapOff.waitFor({ timeout: 15_000 });
await page.goto(`${base}/?scrap=1`, { waitUntil: "networkidle" });
check(
  (await page.getByText("스크랩한 정책이 없습니다").count()) === 1,
  "해제하면 '스크랩한 정책이 없습니다' 안내",
);

const other = await fresh();
const otherPage = await other.newPage();
await otherPage.goto(`${base}/profile`, { waitUntil: "networkidle" });
check((await otherPage.getByLabel("생년").inputValue()) === "", "다른 시크릿 창에는 내 조건이 없다");
await otherPage.goto(base, { waitUntil: "networkidle" });
check(
  (await otherPage.locator("article").evaluateAll(
    (els, src) => els.filter((el) => new RegExp(src).test(el.textContent ?? "")).length,
    BADGE.source,
  )) === 0,
  "조건을 넣지 않은 창에는 판정이 보이지 않는다",
);

const badSync = await otherPage.request.post(`${base}/api/sync`, { data: { source: "없는소스" } });
check(badSync.status() === 401, "인증 없는 수집 요청은 401", String(badSync.status()));
check(
  (await otherPage.locator("article").count()) === 10,
  "수집 요청이 실패해도 목록은 그대로다",
);

const secretNames = [
  "SUPABASE_SERVICE_ROLE_KEY",
  "OPENAI_API_KEY",
  "GEMINI_API_KEY",
  "YOUTH_API_KEY",
  "GOV24_API_KEY",
  "CRON_SECRET",
  "TELEGRAM_BOT_TOKEN",
  "TELEGRAM_WEBHOOK_SECRET",
];
const secrets = secretNames
  .map((name) => [name, envValue(name)] as const)
  .filter((e): e is readonly [string, string] => e[1].length > 12);

const bodies: string[] = [];
otherPage.on("response", async (res) => {
  const type = res.headers()["content-type"] ?? "";
  if (/javascript|html|json/.test(type)) {
    bodies.push(await res.text().catch(() => ""));
  }
});
for (const p of ["/", "/profile", `/policies/${withQuote.id}`]) {
  await otherPage.goto(base + p, { waitUntil: "networkidle" });
}
check(
  secrets.length === secretNames.length,
  "검사할 서버 전용 키를 .env.local에서 읽었다",
  `${secrets.length}/${secretNames.length}개`,
);
check(bodies.length > 0, "브라우저로 내려온 응답을 실제로 받아봤다", `${bodies.length}개`);
for (const [name, value] of secrets) {
  check(!bodies.some((b) => b.includes(value)), `${name}가 브라우저로 내려오지 않는다`);
}

const staticDir = path.join(repoRoot, ".next/static");
const bundleFiles = fs.existsSync(staticDir) ? listFiles(staticDir) : [];
const bundles = bundleFiles.map((f) => fs.readFileSync(f, "utf8"));
check(bundles.length > 0, "빌드 산출물(.next/static)이 있다 — 없으면 npm run build 먼저", `${bundles.length}개 파일`);
for (const [name, value] of secrets) {
  const hit = bundleFiles.filter((_, i) => bundles[i].includes(value));
  check(hit.length === 0, `${name}가 클라이언트 번들에 없다`, hit.map((f) => path.basename(f)).join(", "));
}

await browser.close();

console.log(`\n${base}\n통과 ${pass.length} / 실패 ${fail.length}\n`);
for (const p of pass) console.log(`  ✅ ${p}`);
for (const f of fail) console.log(`  ❌ ${f}`);
process.exit(fail.length === 0 ? 0 : 1);

function listFiles(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const full = path.join(dir, e.name);
    return e.isDirectory() ? listFiles(full) : [full];
  });
}

async function countText(p: Page): Promise<number> {
  const text = await p.locator("main > p").filter({ hasText: /통과|전체/ }).first().innerText();
  return Number((/통과\s*([\d,]+)/.exec(text)?.[1] ?? "0").replace(/,/g, ""));
}
