import { CAPITAL_AREA_SIDOS, SIDO_NAMES } from "@/lib/sources/region";
import { SIGUNGU_BY_SIDO } from "@/lib/sources/regions.generated";

export type Option = { code: string; label: string };

export const GENDERS: Option[] = [
  { code: "JA0101", label: "남성" },
  { code: "JA0102", label: "여성" },
];

export const INCOME_BRACKETS: Option[] = [
  { code: "JA0201", label: "중위소득 0~50%" },
  { code: "JA0202", label: "중위소득 51~75%" },
  { code: "JA0203", label: "중위소득 76~100%" },
  { code: "JA0204", label: "중위소득 101~200%" },
  { code: "JA0205", label: "중위소득 200% 초과" },
];

export const INCOME_BRACKET_RATIOS: Record<string, [number, number | null]> = {
  JA0201: [0, 50],
  JA0202: [51, 75],
  JA0203: [76, 100],
  JA0204: [101, 200],
  JA0205: [200, null],
};

// Announced every summer for the next year. Update all three together.
export const MEDIAN_INCOME_YEAR = 2027;

export const MEDIAN_INCOME_MONTHLY: Record<1 | 4, number> = {
  1: 2_736_042,
  4: 6_929_885,
};

export const MEDIAN_INCOME_SOURCE = {
  label: "보건복지부",
  url: "https://www.mohw.go.kr/board.es?mid=a10503010100&bid=0027&act=view&list_no=1491453",
};

export const SITUATIONS: Option[] = [
  { code: "JA0326", label: "근로자/직장인" },
  { code: "JA0327", label: "구직자/실업자" },
  { code: "JA0320", label: "대학생/대학원생" },
  { code: "JA0319", label: "고등학생" },
  { code: "JA0318", label: "중학생" },
  { code: "JA0317", label: "초등학생" },
  { code: "JA0328", label: "장애인" },
  { code: "JA0329", label: "국가보훈대상자" },
  { code: "JA0330", label: "질병/질환자" },
  { code: "JA0301", label: "예비부모/난임" },
  { code: "JA0302", label: "임산부" },
  { code: "JA0303", label: "출산/입양" },
  { code: "JA0313", label: "농업인" },
  { code: "JA0314", label: "어업인" },
  { code: "JA0315", label: "축산업인" },
  { code: "JA0316", label: "임업인" },
];

export const HOUSEHOLDS: Option[] = [
  { code: "JA0404", label: "1인가구" },
  { code: "JA0412", label: "무주택세대" },
  { code: "JA0411", label: "다자녀가구" },
  { code: "JA0403", label: "한부모가정/조손가정" },
  { code: "JA0414", label: "확대가족" },
  { code: "JA0413", label: "신규전입" },
  { code: "JA0401", label: "다문화가족" },
  { code: "JA0402", label: "북한이탈주민" },
];

// Health and origin need their own consent (개인정보 보호법 제23조).
export const SENSITIVE_CODES = ["JA0328", "JA0330", "JA0301", "JA0302", "JA0401", "JA0402"];

export const BUSINESS_STATUSES: Option[] = [
  { code: "JA1101", label: "예비창업자" },
  { code: "JA1102", label: "영업중" },
  { code: "JA1103", label: "생계곤란/폐업예정자" },
];

export const SIDO_OPTIONS: Option[] = CAPITAL_AREA_SIDOS.map((code) => ({
  code,
  label: SIDO_NAMES[code],
}));

export const SIGUNGU_OPTIONS: Record<string, string[]> = Object.fromEntries(
  CAPITAL_AREA_SIDOS.map((code) => [code, SIGUNGU_BY_SIDO[code] ?? []]),
);

export const BIRTH_YEAR_MIN = 1900;

export const CODE_LABELS: Record<string, string> = Object.fromEntries(
  [...GENDERS, ...INCOME_BRACKETS, ...SITUATIONS, ...HOUSEHOLDS, ...BUSINESS_STATUSES].map((o) => [
    o.code,
    o.label,
  ]),
);
