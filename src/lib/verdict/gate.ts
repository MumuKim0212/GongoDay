import { CODE_LABELS } from "@/lib/profile/schema";

export type EligibilityCodes = {
  gender?: string[];
  income?: string[];
  situation?: string[];
  household?: string[];
  business?: string[];
  no_limit?: string[];
  unknown?: Record<string, unknown>;
};

export type PolicyConditions = {
  age_min: number | null;
  age_max: number | null;
  is_nationwide: boolean;
  region_sidos: string[];
  region_sigungu: string | null;
  audiences: string[];
  eligibility_codes: EligibilityCodes;
};

export type Profile = {
  birth_year: number | null;
  gender: string | null;
  region_sido: string | null;
  region_sigungu: string | null;
  income_bracket: string | null;
  situations: string[];
  household: string[];
  business_status: string | null;
};

export type GateResult = { pass: true } | { pass: false; blockers: string[] };

type CheckedGroup = "gender" | "income" | "situation" | "business";

export const INDIVIDUAL_AUDIENCES = ["개인", "소상공인", "가구"];

export const NO_AGE_LIMIT = 120;

export const AGE_SLACK = 1;

export const GATE_VERSION = 1;

const ANY_CODE: Partial<Record<CheckedGroup, string>> = {
  situation: "JA0322",
};

const GROUP_LABEL: Record<CheckedGroup, string> = {
  gender: "성별",
  income: "소득",
  situation: "개인 상황",
  business: "사업자 상황",
};

const MAX_LABELS = 3;

export function ageFromBirthYear(birthYear: number, refYear = new Date().getFullYear()): number {
  return refYear - birthYear;
}

export function checkGate(
  policy: PolicyConditions,
  profile: Profile,
  refYear?: number,
): GateResult {
  const blockers: string[] = [];
  const codes = policy.eligibility_codes;

  if (profile.birth_year !== null) {
    const age = ageFromBirthYear(profile.birth_year, refYear);
    const min = policy.age_min;
    const max = policy.age_max !== null && policy.age_max < NO_AGE_LIMIT ? policy.age_max : null;

    if ((min !== null && age < min - AGE_SLACK) || (max !== null && age > max + AGE_SLACK)) {
      blockers.push(`나이 조건 불일치 (정책 ${ageRangeLabel(min, max)}, 입력 ${age}세)`);
    }
  }

  if (
    profile.region_sido !== null &&
    !policy.is_nationwide &&
    policy.region_sidos.length > 0 &&
    !policy.region_sidos.includes(profile.region_sido)
  ) {
    blockers.push("거주 지역 조건 불일치 (정책 대상 지역이 아닙니다)");
  }

  if (
    policy.region_sigungu !== null &&
    profile.region_sigungu !== null &&
    policy.region_sigungu !== profile.region_sigungu
  ) {
    blockers.push(`시군구 조건 불일치 (정책 대상 ${policy.region_sigungu})`);
  }

  if (
    policy.audiences.length > 0 &&
    !policy.audiences.some((a) => INDIVIDUAL_AUDIENCES.includes(a))
  ) {
    blockers.push(`신청 대상 불일치 (${policy.audiences.join("·")} 대상, 개인은 신청할 수 없습니다)`);
  }

  checkCodeGroup(blockers, codes, "gender", toCodes(profile.gender));
  checkCodeGroup(blockers, codes, "income", toCodes(profile.income_bracket));
  checkCodeGroup(blockers, codes, "situation", profile.situations);
  checkCodeGroup(blockers, codes, "business", toCodes(profile.business_status));

  return blockers.length === 0 ? { pass: true } : { pass: false, blockers };
}

function checkCodeGroup(
  blockers: string[],
  codes: EligibilityCodes,
  group: CheckedGroup,
  mine: string[],
): void {
  const required = codes[group] ?? [];
  if (required.length === 0) return;
  if (codes.no_limit?.includes(group)) return;

  const anyCode = ANY_CODE[group];
  if (anyCode !== undefined && required.includes(anyCode)) return;

  if (mine.length === 0) return;
  if (mine.some((code) => required.includes(code))) return;

  const target = targetLabel(required);
  blockers.push(
    target === null
      ? `${GROUP_LABEL[group]} 조건 불일치`
      : `${GROUP_LABEL[group]} 조건 불일치 (정책 대상: ${target})`,
  );
}

function targetLabel(required: string[]): string | null {
  const labels = required.map((code) => CODE_LABELS[code]).filter((v) => v !== undefined);
  if (labels.length === 0) return null;
  return labels.length <= MAX_LABELS
    ? labels.join(", ")
    : `${labels.slice(0, MAX_LABELS).join(", ")} 외 ${labels.length - MAX_LABELS}개`;
}

function toCodes(value: string | null): string[] {
  return value === null ? [] : [value];
}

function ageRangeLabel(min: number | null, max: number | null): string {
  if (min !== null && max !== null) return `${min}~${max}세`;
  if (min !== null) return `${min}세 이상`;
  return `${max}세 이하`;
}
