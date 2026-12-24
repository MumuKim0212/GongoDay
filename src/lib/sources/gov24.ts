import { applyEndDate } from "../policies/deadline";
import { toCategories } from "./category";
import { gov24Region } from "./region";
import {
  FETCH_TIMEOUT_MS,
  age,
  emptyCodes,
  text,
  timestamp,
  type EligibilityCodes,
  type PolicyInsert,
} from "./types";

const BASE = "https://api.odcloud.kr/api/gov24/v3";

type Raw = Record<string, unknown>;

const CODE_GROUPS = {
  gender: ["JA0101", "JA0102"],
  income: ["JA0201", "JA0202", "JA0203", "JA0204", "JA0205"],
  situation: [
    "JA0301", "JA0302", "JA0303", "JA0313", "JA0314", "JA0315", "JA0316",
    "JA0317", "JA0318", "JA0319", "JA0320", "JA0322", "JA0326", "JA0327",
    "JA0328", "JA0329", "JA0330",
  ],
  household: [
    "JA0401", "JA0402", "JA0403", "JA0404", "JA0410",
    "JA0411", "JA0412", "JA0413", "JA0414",
  ],
  business: ["JA1101", "JA1102", "JA1103"],
} as const;

type Cond = Record<string, string>;

async function get(path: string, page: number, perPage: number, cond: Cond = {}) {
  const key = process.env.GOV24_API_KEY;
  if (!key) throw new Error("환경 변수 GOV24_API_KEY가 없습니다.");

  const params = new URLSearchParams({ page: String(page), perPage: String(perPage), returnType: "JSON" });
  for (const [k, v] of Object.entries(cond)) params.set(`cond[${k}]`, v);

  const res = await fetch(`${BASE}/${path}?${params}`, {
    headers: { Authorization: key },
    cache: "no-store",
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`정부24 ${path} HTTP ${res.status} (page ${page})`);

  const body = (await res.json()) as { totalCount?: number; matchCount?: number; data?: Raw[] };
  if (!Array.isArray(body.data)) throw new Error(`정부24 ${path} 응답에 data가 없습니다 (page ${page})`);
  return { ...body, data: body.data };
}

export async function fetchPage(page: number, size: number) {
  const [list, conds] = await Promise.all([
    get("serviceList", page, size),
    get("supportConditions", page, size),
  ]);

  const byId = new Map<string, Raw>();
  for (const c of conds.data) {
    const id = text(c["서비스ID"]);
    if (id) byId.set(id, c);
  }

  const items = list.data.map((svc) => {
    const id = text(svc["서비스ID"]);
    return { svc, cond: (id && byId.get(id)) || null };
  });

  return {
    items,
    totalCount: list.totalCount ?? 0,
    joinMisses: items.filter((i) => !i.cond).length,
  };
}

export async function fetchChangedList(
  field: "등록일시" | "수정일시",
  since: string,
  maxItems: number,
): Promise<{ items: Raw[] | null; matchCount: number }> {
  const res = await get("serviceList", 1, maxItems, { [`${field}::GTE`]: since });
  const matchCount = res.matchCount ?? res.totalCount ?? 0;
  if (matchCount > maxItems) return { items: null, matchCount };
  return { items: res.data, matchCount };
}

export async function fetchAllConditions(): Promise<Map<string, Raw>> {
  const PER_PAGE = 2000;
  const out = new Map<string, Raw>();
  for (let page = 1; ; page++) {
    const res = await get("supportConditions", page, PER_PAGE);
    for (const c of res.data) {
      const id = text(c["서비스ID"]);
      if (id) out.set(id, c);
    }
    if (res.data.length < PER_PAGE) break;
  }
  // Without this, every new policy would be stored as if it had no conditions.
  if (out.size === 0) throw new Error("정부24 supportConditions 응답이 비어 있습니다");
  return out;
}

function toCodes(cond: Raw | null): EligibilityCodes {
  const out = emptyCodes();
  if (!cond) return out;

  for (const [group, codes] of Object.entries(CODE_GROUPS)) {
    const yes = codes.filter((c) => String(cond[c] ?? "").trim().toUpperCase() === "Y");
    if (yes.length === 0) continue;
    if (yes.length === codes.length) {
      out.no_limit.push(group);
      continue;
    }
    out[group as keyof typeof CODE_GROUPS] = yes;
  }
  return out;
}

export function toPolicy(raw: unknown): PolicyInsert {
  const { svc, cond } = (raw ?? {}) as { svc: Raw; cond: Raw | null };
  const s = svc ?? {};

  return {
    source: "gov24",
    external_id: String(s["서비스ID"] ?? ""),
    title: text(s["서비스명"]) ?? "(제목 없음)",

    summary: text(s["서비스목적요약"]),
    eligibility_text: text(s["지원대상"]),
    criteria_text: text(s["선정기준"]),
    support_text: text(s["지원내용"]),
    income_text: null,
    etc_text: null,

    apply_method_text: text(s["신청방법"]),
    document_text: text(s["구비서류"]),
    screening_text: null,

    ...gov24Region(s["소관기관명"], s["소관기관유형"], s["서비스명"]),

    categories: toCategories(s["서비스분야"]),
    audiences: String(s["사용자구분"] ?? "")
      .split("||")
      .map((a) => a.trim())
      .filter(Boolean),
    raw_category: text(s["서비스분야"]),

    age_min: cond ? age(cond["JA0110"]) : null,
    age_max: cond ? age(cond["JA0111"]) : null,
    eligibility_codes: toCodes(cond),

    org_name: text(s["소관기관명"]),
    org_type: text(s["소관기관유형"]),
    keywords: null,
    apply_period: text(s["신청기한"]),
    apply_end: applyEndDate(text(s["신청기한"])),
    closed_reason: null,
    biz_period_etc: null,
    source_url: text(s["상세조회URL"]) ?? text(s["온라인신청사이트URL"]),

    raw: { svc: s, cond },
    source_registered_at: timestamp(s["등록일시"]),
    source_updated_at: timestamp(s["수정일시"]),
  };
}
