import { chromium, type Page } from "playwright";

import { HOUSEHOLDS, SIGUNGU_OPTIONS, SITUATIONS } from "../src/lib/profile/schema";
import { removeMembers, signInAsNewMember } from "./member.mjs";

const base = process.env.BASE_URL ?? "http://localhost:3000";

const pass: string[] = [];
const fail: string[] = [];
const check = (ok: boolean, label: string, detail = "") =>
  (ok ? pass : fail).push(`${label}${detail ? ` — ${detail}` : ""}`);

check(
  !SITUATIONS.some((o) => o.code === "JA0322"),
  "개인상황 선택지에 JA0322(해당사항없음)가 없다",
);
check(
  !HOUSEHOLDS.some((o) => o.code === "JA0410"),
  "가구상황 선택지에 JA0410(해당사항없음)이 없다",
);
check(
  SIGUNGU_OPTIONS["11"].length === 25 &&
    SIGUNGU_OPTIONS["28"].length === 11 &&
    SIGUNGU_OPTIONS["41"].length === 31,
  "시군구 선택지가 수집 데이터 도출값과 같다 (서울 25 · 인천 11 · 경기 31)",
  [11, 28, 41].map((s) => SIGUNGU_OPTIONS[String(s)].length).join("/"),
);

const browser = await chromium.launch();
const newPage = async () =>
  (await browser.newContext({ viewport: { width: 1000, height: 1400 } })).newPage();

async function save(page: Page) {
  await page.getByRole("button", { name: /^저장$/ }).click();
  await page.waitForURL(`${base}/`, { timeout: 20000 });
}

const reopen = (page: Page) => page.goto(`${base}/profile`, { waitUntil: "networkidle" });

const group = (page: Page, name: string) => page.getByRole("group", { name });

const chip = async (page: Page, groupName: string, label: string) => {
  const box = group(page, groupName)
    .locator("label")
    .filter({ hasText: new RegExp(`^${label}$`) })
    .first();
  if (await box.locator("input").isChecked()) return;
  await box.click();
};

async function passedCount(page: Page): Promise<number> {
  const text = await page
    .locator("main > p")
    .filter({ hasText: "1차 조건 통과" })
    .first()
    .innerText();
  return Number((/통과\s*([\d,]+)/.exec(text)?.[1] ?? "0").replace(/,/g, ""));
}

const anon = await newPage();
await anon.goto(`${base}/profile`, { waitUntil: "networkidle" });
check(new URL(anon.url()).pathname === "/login", "로그인하지 않으면 로그인 화면으로 보낸다", anon.url());

const a = await newPage();
await signInAsNewMember(a, base);

await a.getByLabel("이름(닉네임)").fill("검증회원");
await a.getByLabel("생년").selectOption("1998");
await a.getByLabel("시도").selectOption("11");
await a.getByLabel("시군구").selectOption("동대문구");
await chip(a, "성별", "남성");
await a.getByLabel("소득 구간").selectOption("JA0203");
await chip(a, "개인 상황", "근로자/직장인");
await chip(a, "가구 상황", "1인가구");
await chip(a, "사업자 상황", "예비창업자");
await save(a);

await reopen(a);
check((await a.getByLabel("이름(닉네임)").inputValue()) === "검증회원", "새로고침 후 닉네임 유지");
check((await a.getByLabel("생년").inputValue()) === "1998", "새로고침 후 생년 유지");
check((await a.getByLabel("시도").inputValue()) === "11", "새로고침 후 시도 유지");
check((await a.getByLabel("시군구").inputValue()) === "동대문구", "새로고침 후 시군구 유지");
check(await group(a, "성별").getByRole("radio", { name: "남성" }).isChecked(), "새로고침 후 성별 유지");
check((await a.getByLabel("소득 구간").inputValue()) === "JA0203", "새로고침 후 소득 유지");
check(
  await group(a, "개인 상황").getByRole("checkbox", { name: "근로자/직장인" }).isChecked(),
  "새로고침 후 개인상황 유지",
);
check(
  await group(a, "가구 상황").getByRole("checkbox", { name: "1인가구" }).isChecked(),
  "새로고침 후 가구상황 유지",
);
check(
  await group(a, "사업자 상황").getByRole("radio", { name: "예비창업자" }).isChecked(),
  "새로고침 후 사업자상황 유지",
);

await anon.goto(base, { waitUntil: "networkidle" });
const before = await passedCount(anon);

await a.goto(base, { waitUntil: "networkidle" });
const after = await passedCount(a);
check(
  before > 0 && after < before,
  "저장한 조건이 목록을 좁힌다 (28세·서울·동대문구)",
  `조건 없음 ${before}건 → 조건 있음 ${after}건`,
);
check(await a.getByRole("link", { name: "내 조건 수정" }).isVisible(), "프로필이 있으면 수정 링크");
check(await a.locator("header").getByText("검증회원님", { exact: true }).isVisible(), "목록 오른쪽 위에 닉네임이 보인다");

const b = await newPage();
await signInAsNewMember(b, base);

check((await b.getByLabel("시도").inputValue()) === "", "다른 세션에는 A의 시도가 안 보인다");
check((await b.getByLabel("시군구").inputValue()) === "", "다른 세션에는 A의 시군구가 안 보인다");
check(
  !(await group(b, "개인 상황").getByRole("checkbox", { name: "근로자/직장인" }).isChecked()),
  "다른 세션에는 A의 개인상황이 안 보인다",
);
check(await b.getByRole("link", { name: "내 조건 입력하기" }).isHidden(), "프로필 폼은 세션 B에도 열린다");

await b.getByLabel("생년").selectOption("");
await save(b);
check(!(await b.locator("header").innerText()).includes("님"), "닉네임이 없으면 이름 자리를 비운다");
await reopen(b);
check((await b.getByLabel("생년").inputValue()) === "", "채운 값을 다시 비울 수 있다");

await b.getByLabel("생년").selectOption("1990");
await save(b);
await reopen(b);
check((await b.getByLabel("생년").inputValue()) === "1990", "생년만 채워도 저장된다");
check((await b.getByLabel("시도").inputValue()) === "", "안 채운 항목은 빈 채로 남는다");

await b.evaluate(() => {
  const select = document.querySelector('select[name="region_sigungu"]') as HTMLSelectElement;
  select.disabled = false;
  select.insertAdjacentHTML("beforeend", '<option value="중구">중구</option>');
  select.value = "중구";
});
await save(b);
await reopen(b);
check(
  (await b.getByLabel("시군구").inputValue()) === "",
  "시도 없이 온 시군구는 버린다",
  await b.getByLabel("시군구").inputValue(),
);

const consent = b.locator('input[name="sensitive_agreed"]');
check((await consent.count()) === 0, "민감 항목이 없으면 따로 동의를 받지 않는다");
await chip(b, "개인 상황", "장애인");
await b.getByRole("button", { name: /^저장$/ }).click();
check(
  (await consent.evaluate((el: HTMLInputElement) => el.validity.valueMissing)) && b.url() === `${base}/profile`,
  "민감 항목은 동의하지 않으면 저장되지 않는다",
);
await consent.check();
await save(b);
await reopen(b);
check(
  (await group(b, "개인 상황").getByRole("checkbox", { name: "장애인" }).isChecked()) && (await consent.isChecked()),
  "동의하면 민감 항목이 저장된다",
);

await b.getByText("계정 삭제", { exact: true }).click();
await b.getByRole("button", { name: "모두 지우고 탈퇴하기" }).click();
await b.waitForURL(`${base}/`, { timeout: 20_000 });
await reopen(b);
check(new URL(b.url()).pathname === "/login", "계정을 삭제하면 로그아웃된다", b.url());

await browser.close();
await removeMembers();

console.log(`\n통과 ${pass.length} / 실패 ${fail.length}\n`);
for (const p of pass) console.log(`  ✅ ${p}`);
for (const f of fail) console.log(`  ❌ ${f}`);
process.exit(fail.length === 0 ? 0 : 1);
