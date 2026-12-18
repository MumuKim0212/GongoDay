import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const env = Object.fromEntries(
  fs
    .readFileSync(path.join(repoRoot, ".env.local"), "utf8")
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith("#") && l.includes("="))
    .map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1)]),
);

const KEY = env.GOV24_API_KEY;
if (!KEY) throw new Error(".env.local에 GOV24_API_KEY가 없습니다.");

const BASE = "https://api.odcloud.kr/api/gov24/v3";
type Raw = Record<string, unknown>;

const ENCODINGS = {
  encoded: (k: string, v: string) => `${encodeURIComponent(`cond[${k}]`)}=${encodeURIComponent(v)}`,
  raw: (k: string, v: string) => `cond[${encodeURI(k)}]=${encodeURIComponent(v)}`,
};

async function call(endpoint: string, perPage: number, cond?: { k: string; v: string; enc: keyof typeof ENCODINGS }) {
  let url = `${BASE}/${endpoint}?page=1&perPage=${perPage}&returnType=JSON`;
  if (cond) url += `&${ENCODINGS[cond.enc](cond.k, cond.v)}`;
  const res = await fetch(url, { headers: { Authorization: KEY }, cache: "no-store" });
  const body = await res.text();
  if (!res.ok) return { status: res.status, matchCount: null as number | null, data: [] as Raw[], body: body.slice(0, 120) };
  const json = JSON.parse(body) as { matchCount?: number; totalCount?: number; data?: Raw[] };
  return { status: res.status, matchCount: json.matchCount ?? json.totalCount ?? null, data: json.data ?? [], body: "" };
}

function formats(d: { y: string; m: string; day: string }) {
  return {
    YYYYMMDD: `${d.y}${d.m}${d.day}`,
    "YYYY-MM-DD": `${d.y}-${d.m}-${d.day}`,
    "YYYY-MM-DD HH:mm:ss": `${d.y}-${d.m}-${d.day} 00:00:00`,
    YYYYMMDDHHmmss: `${d.y}${d.m}${d.day}000000`,
    "YYYY-MM-DDTHH:mm:ss": `${d.y}-${d.m}-${d.day}T00:00:00`,
  };
}
const k = new Date(Date.now() + 9 * 3600_000);
k.setUTCDate(k.getUTCDate() - 1);
const yesterday = formats({
  y: String(k.getUTCFullYear()),
  m: String(k.getUTCMonth() + 1).padStart(2, "0"),
  day: String(k.getUTCDate()).padStart(2, "0"),
});
const future = formats({ y: "2099", m: "01", day: "01" });

const head = await call("serviceList", 3);
console.log(`\n[1] 원문 날짜 모양 (조건 없음, ${head.matchCount}건)`);
for (const s of head.data) {
  console.log(`  ${s["서비스ID"]}  등록일시=${JSON.stringify(s["등록일시"])}  수정일시=${JSON.stringify(s["수정일시"])}`);
}
const total = head.matchCount ?? 0;

console.log(`\n[2] 날짜 조건 — 어제(${yesterday.YYYYMMDD})부터 / 2099년부터의 matchCount (전량 ${total})`);
const works: string[] = [];
for (const field of ["등록일시", "수정일시"]) {
  for (const enc of Object.keys(ENCODINGS) as (keyof typeof ENCODINGS)[]) {
    for (const fmt of Object.keys(yesterday) as (keyof typeof yesterday)[]) {
      const a = await call("serviceList", 20, { k: `${field}::GTE`, v: yesterday[fmt], enc });
      const b = await call("serviceList", 1, { k: `${field}::GTE`, v: future[fmt], enc });
      const show = (r: typeof a) => (r.matchCount === null ? `HTTP ${r.status}` : String(r.matchCount));
      const floor = `${yesterday.YYYYMMDD}000000`;
      const wrong = a.data.filter((d) => String(d[field] ?? "").replace(/\D/g, "") < floor).length;
      const ok = a.matchCount !== null && b.matchCount === 0 && a.matchCount < total && wrong === 0;
      if (ok) works.push(`${field} · ${enc} · ${fmt}`);
      console.log(
        `  ${ok ? "✓" : "✗"} ${field} ${enc.padEnd(7)} ${fmt.padEnd(20)} 어제~ ${show(a).padStart(6)}  2099~ ${show(b).padStart(6)}${wrong ? `  표본 ${wrong}/${a.data.length}건이 기준보다 이름` : ""}${a.body ? "  " + a.body : ""}`,
      );
    }
  }
}

console.log("\n[3] supportConditions 서비스ID 조건");
const target = String(head.data[2]?.["서비스ID"] ?? head.data[0]?.["서비스ID"] ?? "");
for (const enc of Object.keys(ENCODINGS) as (keyof typeof ENCODINGS)[]) {
  const r = await call("supportConditions", 1, { k: "서비스ID::EQ", v: target, enc });
  const got = r.data[0]?.["서비스ID"];
  const ok = r.matchCount === 1 && got === target;
  console.log(`  ${ok ? "✓" : "✗"} ${enc.padEnd(7)} 요청 ${target} → 응답 ${String(got)} (matchCount ${r.matchCount ?? `HTTP ${r.status}`})`);
}

console.log(`\n먹힌 날짜 조합: ${works.length ? works.join(" / ") : "없음"}\n`);
