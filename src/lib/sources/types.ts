export type PolicyInsert = {
  source: "youth" | "gov24";
  external_id: string;
  title: string;

  summary: string | null;
  eligibility_text: string | null;
  criteria_text: string | null;
  support_text: string | null;
  income_text: string | null;
  etc_text: string | null;

  apply_method_text: string | null;
  document_text: string | null;
  screening_text: string | null;

  is_nationwide: boolean;
  region_sidos: string[];
  region_sigungu: string | null;
  region_codes: string[];

  categories: string[];
  audiences: string[];
  raw_category: string | null;

  age_min: number | null;
  age_max: number | null;
  eligibility_codes: EligibilityCodes;

  org_name: string | null;
  org_type: string | null;
  keywords: string | null;
  apply_period: string | null;
  apply_end: string | null;
  biz_period_etc: string | null;
  source_url: string | null;

  raw: unknown;
  source_registered_at: string | null;
  source_updated_at: string | null;
};

export type EligibilityCodes = {
  gender: string[];
  income: string[];
  situation: string[];
  household: string[];
  business: string[];
  no_limit: string[];
  unknown?: Record<string, string | null>;
};

export function emptyCodes(): EligibilityCodes {
  return { gender: [], income: [], situation: [], household: [], business: [], no_limit: [] };
}

export function text(v: unknown): string | null {
  if (typeof v !== "string") return v == null ? null : String(v).trim() || null;
  return v.trim() || null;
}

export function int(v: unknown): number | null {
  if (v == null || v === "") return null;
  const n = Number.parseInt(String(v), 10);
  return Number.isNaN(n) ? null : n;
}

export function age(v: unknown): number | null {
  const n = int(v);
  return n === 0 ? null : n;
}

export function timestamp(v: unknown): string | null {
  const s = text(v);
  if (!s) return null;
  const digits = s.replace(/\D/g, "");
  let iso: string;
  if (digits.length >= 14) {
    iso = `${digits.slice(0, 4)}-${digits.slice(4, 6)}-${digits.slice(6, 8)}T${digits.slice(8, 10)}:${digits.slice(10, 12)}:${digits.slice(12, 14)}Z`;
  } else if (digits.length >= 8) {
    iso = `${digits.slice(0, 4)}-${digits.slice(4, 6)}-${digits.slice(6, 8)}T00:00:00Z`;
  } else {
    return null;
  }
  return Number.isNaN(Date.parse(iso)) ? null : iso;
}
