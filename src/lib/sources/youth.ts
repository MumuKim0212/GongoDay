import { applyEndDate } from "../policies/deadline";
import { toCategories } from "./category";
import { youthRegion } from "./region";
import { age, emptyCodes, text, timestamp, type PolicyInsert } from "./types";

const ENDPOINT = "https://www.youthcenter.go.kr/go/ythip/getPlcy";

type Raw = Record<string, unknown>;

export async function fetchPage(page: number, size: number) {
  const key = process.env.YOUTH_API_KEY;
  if (!key) throw new Error("환경 변수 YOUTH_API_KEY가 없습니다.");

  const url = `${ENDPOINT}?apiKeyNm=${encodeURIComponent(key)}&pageNum=${page}&pageSize=${size}&rtnType=json`;
  const res = await fetch(url, { cache: "no-store" });
  if (!res.ok) throw new Error(`온통청년 HTTP ${res.status} (page ${page})`);

  const body = (await res.json()) as {
    resultCode?: number;
    resultMessage?: string;
    result?: { pagging?: { totCount?: number }; youthPolicyList?: Raw[] };
  };

  if (body.resultCode !== 200) {
    throw new Error(`온통청년 resultCode ${body.resultCode}: ${body.resultMessage ?? ""}`);
  }

  return {
    items: body.result?.youthPolicyList ?? [],
    totalCount: body.result?.pagging?.totCount ?? 0,
  };
}

export function toPolicy(raw: unknown): PolicyInsert {
  const r = (raw ?? {}) as Raw;

  return {
    source: "youth",
    external_id: String(r.plcyNo ?? ""),
    title: text(r.plcyNm) ?? "(제목 없음)",

    summary: text(r.plcyExplnCn),
    eligibility_text: text(r.addAplyQlfcCndCn),
    criteria_text: text(r.ptcpPrpTrgtCn),
    support_text: text(r.plcySprtCn),
    income_text: text(r.earnEtcCn),
    etc_text: text(r.etcMttrCn),

    apply_method_text: text(r.plcyAplyMthdCn),
    document_text: text(r.sbmsnDcmntCn),
    screening_text: text(r.srngMthdCn),

    ...youthRegion(r.zipCd),

    categories: toCategories(r.lclsfNm),
    audiences: [],
    raw_category: text(r.lclsfNm),

    age_min: age(r.sprtTrgtMinAge),
    age_max: age(r.sprtTrgtMaxAge),

    eligibility_codes: {
      ...emptyCodes(),
      unknown: {
        earnCndSeCd: text(r.earnCndSeCd),
        jobCd: text(r.jobCd),
        schoolCd: text(r.schoolCd),
        plcyMajorCd: text(r.plcyMajorCd),
        mrgSttsCd: text(r.mrgSttsCd),
        sbizCd: text(r.sbizCd),
        aplyPrdSeCd: text(r.aplyPrdSeCd),
      },
    },

    org_name: text(r.sprvsnInstCdNm),
    org_type: null,
    keywords: text(r.plcyKywdNm),
    apply_period: text(r.aplyYmd),
    apply_end: applyEndDate(text(r.aplyYmd)),
    biz_period_etc: text(r.bizPrdEtcCn),
    source_url: text(r.refUrlAddr1) ?? text(r.refUrlAddr2) ?? text(r.aplyUrlAddr),

    raw: r,
    source_registered_at: timestamp(r.frstRegDt),
    source_updated_at: timestamp(r.lastMdfcnDt),
  };
}
