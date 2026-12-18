import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  SYSTEM_PROMPT,
  buildProfileText,
  buildSourceText,
  buildUserText,
  type PolicySourceFields,
} from "../src/lib/verdict/prompt";
import { validateVerdict } from "../src/lib/verdict/validate";
import { RESPONSE_SCHEMA as GEMINI_SCHEMA } from "../src/lib/verdict/gemini";
import { RESPONSE_SCHEMA as OPENAI_SCHEMA } from "../src/lib/verdict/openai";
import { scoreOf } from "../src/lib/verdict/score";
import { checkGate, type PolicyConditions, type Profile } from "../src/lib/verdict/gate";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const env = Object.fromEntries(
  fs
    .readFileSync(path.join(repoRoot, ".env.local"), "utf8")
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith("#") && l.includes("="))
    .map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1)]),
);

const MODELS = (
  process.env.MODELS ??
  "gemini-3.5-flash-lite,gemini-3.5-flash,gemini-3.6-flash,gpt-5.6-luna,gpt-5.6-terra,gpt-5.4,gpt-5.4-mini"
)
  .split(",")
  .map((m) => m.trim())
  .filter(Boolean);

const SAMPLE_SIZE = 30;
const DETERMINISM_SIZE = 10;
const TIMEOUT_MS = 15_000;
const CONCURRENCY = 5;

const REF_YEAR = 2026;
const ME: Profile = {
  birth_year: 1998,
  gender: null,
  region_sido: "11",
  region_sigungu: "동대문구",
  income_bracket: null,
  situations: ["JA0326"],
  household: ["JA0404"],
  business_status: null,
};

const PROFILE_TEXT = buildProfileText(ME, REF_YEAR);

const MEASURED_PROFILE_TEXT = `- 나이: ${REF_YEAR - ME.birth_year!}세 (${ME.birth_year}년생)
- 거주지: 서울특별시 동대문구
- 개인 상황: 근로자/직장인
- 가구 상황: 1인가구`;

if (PROFILE_TEXT !== MEASURED_PROFILE_TEXT) {
  console.error("사용자 조건 텍스트가 §5.1.2 실측 때와 다르다. 모델 비교 수치를 다시 재야 한다.\n");
  console.error(`실측:\n${MEASURED_PROFILE_TEXT}\n\n현재:\n${PROFILE_TEXT}`);
  process.exit(1);
}

type Row = PolicySourceFields & PolicyConditions & { id: string; source: string; categories: string[] };

const COLUMNS = [
  "id", "source", "title", "summary", "org_name", "eligibility_text", "criteria_text",
  "support_text", "income_text", "etc_text", "apply_period", "biz_period_etc",
  "age_min", "age_max", "is_nationwide", "region_sidos", "region_sigungu", "audiences",
  "eligibility_codes", "categories",
].join(",");

async function fetchCandidates(): Promise<Row[]> {
  const url = env.NEXT_PUBLIC_SUPABASE_URL;
  const key = env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const rows: Row[] = [];
  for (let offset = 0; offset < 4000; offset += 1000) {
    const res = await fetch(
      `${url}/rest/v1/policies?select=${COLUMNS}&order=id&limit=1000&offset=${offset}`,
      { headers: { apikey: key, Authorization: `Bearer ${key}` } },
    );
    if (!res.ok) throw new Error(`${res.status} ${await res.text()}`);
    const page = (await res.json()) as Row[];
    rows.push(...page);
    if (page.length < 1000) break;
  }
  return rows;
}

function isOpenAI(model: string): boolean {
  return model.startsWith("gpt-");
}

async function callGeminiModel(model: string, sourceText: string, started: number, controller: AbortController) {
  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${env.GEMINI_API_KEY}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: controller.signal,
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: SYSTEM_PROMPT }] },
        contents: [{ role: "user", parts: [{ text: buildUserText(PROFILE_TEXT, sourceText) }] }],
        generationConfig: {
          temperature: 0,
          responseMimeType: "application/json",
          responseSchema: GEMINI_SCHEMA,
        },
      }),
    },
  );

  const ms = Date.now() - started;
  if (!res.ok) return { ms, error: `HTTP ${res.status}`, raw: null };

  const body = await res.json();
  const text = body?.candidates?.[0]?.content?.parts?.[0]?.text;
  if (typeof text !== "string") return { ms, error: "본문 없음", raw: null };

  try {
    return { ms, error: null, raw: JSON.parse(text) };
  } catch {
    return { ms, error: "JSON 파싱 실패", raw: null };
  }
}

async function callOpenAIModel(model: string, sourceText: string, started: number, controller: AbortController) {
  const res = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${env.OPENAI_API_KEY}` },
    signal: controller.signal,
    body: JSON.stringify({
      model,
      messages: [
        { role: "system", content: SYSTEM_PROMPT },
        { role: "user", content: buildUserText(PROFILE_TEXT, sourceText) },
      ],
      response_format: {
        type: "json_schema",
        json_schema: { name: "verdict", strict: true, schema: OPENAI_SCHEMA },
      },
    }),
  });

  const ms = Date.now() - started;
  if (!res.ok) return { ms, error: `HTTP ${res.status}`, raw: null };

  const body = await res.json();
  const text = body?.choices?.[0]?.message?.content;
  if (typeof text !== "string") return { ms, error: "본문 없음", raw: null };

  try {
    return { ms, error: null, raw: JSON.parse(text) };
  } catch {
    return { ms, error: "JSON 파싱 실패", raw: null };
  }
}

async function callModel(model: string, sourceText: string) {
  const started = Date.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);

  try {
    return isOpenAI(model)
      ? await callOpenAIModel(model, sourceText, started, controller)
      : await callGeminiModel(model, sourceText, started, controller);
  } catch (e) {
    return {
      ms: Date.now() - started,
      error: controller.signal.aborted ? "타임아웃" : String(e).slice(0, 60),
      raw: null,
    };
  } finally {
    clearTimeout(timer);
  }
}

async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (next < items.length) {
        const i = next++;
        out[i] = await fn(items[i]);
      }
    }),
  );
  return out;
}

const pct = (n: number, d: number) => (d === 0 ? "—" : `${((100 * n) / d).toFixed(1)}%`);
const quantile = (xs: number[], q: number) => {
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor(q * s.length))] ?? 0;
};

const all = await fetchCandidates();

const reaching = all.filter(
  (r) =>
    (r.is_nationwide || r.region_sidos.includes("11")) &&
    (r.age_min === null || r.age_min <= 29) &&
    (r.age_max === null || r.age_max >= 27) &&
    r.categories.some((c) => c === "job" || c === "housing") &&
    checkGate(r, ME, REF_YEAR).pass,
);

const youth = reaching.filter((r) => r.source === "youth");
const gov24 = reaching.filter((r) => r.source === "gov24");
const sample: Row[] = [];
for (let i = 0; sample.length < SAMPLE_SIZE && (i < youth.length || i < gov24.length); i++) {
  if (i < youth.length && sample.length < SAMPLE_SIZE) sample.push(youth[i]);
  if (i < gov24.length && sample.length < SAMPLE_SIZE) sample.push(gov24[i]);
}

const texts = sample.map((p) => buildSourceText(p));
console.log(
  `게이트 통과 ${reaching.length}건 중 ${sample.length}건 표본 ` +
    `(youth ${sample.filter((s) => s.source === "youth").length} / gov24 ${sample.filter((s) => s.source === "gov24").length})`,
);
console.log(`모델 ${MODELS.length}개 × ${sample.length}건 + 결정론 재실행 ${DETERMINISM_SIZE}건\n`);

type Result = {
  verdict: string | null;
  quoteOk: boolean;
  ms: number;
  error: string | null;
  checks: string[];
  score: number | null;
};
const byModel = new Map<string, Result[]>();
const verdictsByModel = new Map<string, (string | null)[]>();

for (const model of MODELS) {
  const results = await mapLimit(texts, CONCURRENCY, async (sourceText) => {
    const { ms, error, raw } = await callModel(model, sourceText);
    if (error !== null) return { verdict: null, quoteOk: false, ms, error, checks: [], score: null };
    const v = validateVerdict(raw, sourceText);
    return { verdict: v.verdict, quoteOk: v.quote_verified, ms, error: null, checks: v.checks, score: scoreOf(v) };
  });

  const again = await mapLimit(texts.slice(0, DETERMINISM_SIZE), CONCURRENCY, async (sourceText) => {
    const { error, raw } = await callModel(model, sourceText);
    if (error !== null) return null;
    return validateVerdict(raw, sourceText).verdict;
  });
  const stable = again.filter((v, i) => v !== null && v === results[i].verdict).length;

  byModel.set(model, results);
  verdictsByModel.set(model, results.map((r) => r.verdict));

  const ok = results.filter((r) => r.error === null);
  const lat = ok.map((r) => r.ms);
  console.log(`── ${model}`);
  console.log(`   인용 검증 통과   ${pct(results.filter((r) => r.quoteOk).length, results.length)}  (${results.filter((r) => r.quoteOk).length}/${results.length})`);
  console.log(`   호출 실패        ${results.filter((r) => r.error !== null).length}건 ${[...new Set(results.map((r) => r.error).filter(Boolean))].join(", ")}`);
  console.log(`   판정 분포        해당 ${results.filter((r) => r.verdict === "eligible").length} · 애매 ${results.filter((r) => r.verdict === "unclear").length} · 아님 ${results.filter((r) => r.verdict === "ineligible").length}`);
  console.log(`   지연 p50/p95/max ${quantile(lat, 0.5)} / ${quantile(lat, 0.95)} / ${Math.max(0, ...lat)} ms`);
  const scored = results.filter((r) => r.score !== null);
  const dist = [5, 4, 3, 2, 1].map((n) => `${n}점 ${scored.filter((r) => r.score === n).length}`).join(" · ");
  const unclear = results.filter((r) => r.verdict === "unclear");
  const avgChecks = unclear.length === 0 ? 0 : unclear.reduce((a, r) => a + r.checks.length, 0) / unclear.length;
  console.log(`   점수 분포        ${dist}`);
  console.log(
    `   확인 항목        애매 ${unclear.length}건 평균 ${avgChecks.toFixed(1)}개 · 빈 건 ${unclear.filter((r) => r.checks.length === 0).length}`,
  );
  console.log(`   결정론(2회 동일) ${pct(stable, DETERMINISM_SIZE)}`);
  for (const r of unclear.slice(0, 8)) console.log(`     · ${r.checks.join(" / ") || "(빈 배열)"}`);
  console.log();
}

let disagree = 0;
for (let i = 0; i < sample.length; i++) {
  const vs = new Set(MODELS.map((m) => verdictsByModel.get(m)![i]));
  if (vs.size > 1) disagree++;
}
console.log(`모델 간 판정이 갈린 정책: ${disagree}/${sample.length} (${pct(disagree, sample.length)})`);

fs.writeFileSync(
  path.join(repoRoot, "scripts/.model-eval-raw.json"),
  JSON.stringify(
    { at: new Date().toISOString(), sample: sample.map((s) => ({ id: s.id, source: s.source, title: s.title })), byModel: Object.fromEntries(byModel) },
    null,
    2,
  ),
);
