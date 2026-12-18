import {
  BIRTH_YEAR_MIN,
  BUSINESS_STATUSES,
  GENDERS,
  HOUSEHOLDS,
  INCOME_BRACKETS,
  SIDO_OPTIONS,
  SIGUNGU_OPTIONS,
  SITUATIONS,
  type Option,
} from "@/lib/profile/schema";
import type { Profile } from "@/lib/verdict/gate";

function one(value: unknown, options: Option[]): string | null {
  return options.some((o) => o.code === value) ? (value as string) : null;
}

function many(value: unknown, options: Option[]): string[] {
  if (!Array.isArray(value)) return [];
  return [...new Set(value)].filter((v): v is string => options.some((o) => o.code === v));
}

export function normalizeProfile(row: unknown, thisYear = new Date().getFullYear()): Profile {
  const r = (row ?? {}) as Record<string, unknown>;

  const birth = r.birth_year;
  const sido = one(r.region_sido, SIDO_OPTIONS);
  const sigungu = r.region_sigungu;

  return {
    birth_year:
      typeof birth === "number" && Number.isInteger(birth) && birth >= BIRTH_YEAR_MIN && birth <= thisYear
        ? birth
        : null,
    gender: one(r.gender, GENDERS),
    region_sido: sido,
    region_sigungu:
      sido !== null && typeof sigungu === "string" && SIGUNGU_OPTIONS[sido].includes(sigungu) ? sigungu : null,
    income_bracket: one(r.income_bracket, INCOME_BRACKETS),
    situations: many(r.situations, SITUATIONS),
    household: many(r.household, HOUSEHOLDS),
    business_status: one(r.business_status, BUSINESS_STATUSES),
  };
}
