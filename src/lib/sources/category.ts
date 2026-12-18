export const CATEGORIES = [
  "job",
  "housing",
  "edu",
  "welfare",
  "rights",
  "health",
  "birth",
  "farm",
  "etc",
] as const;

export type Category = (typeof CATEGORIES)[number];

export const CATEGORY_LABELS: Record<Category, string> = {
  job: "일자리·창업",
  housing: "주거",
  edu: "교육·훈련",
  welfare: "복지·금융·문화",
  rights: "참여·권리",
  health: "건강·의료",
  birth: "임신·출산",
  farm: "농림축산어업",
  etc: "기타",
};

export const DEFAULT_CATEGORIES: Category[] = ["job", "housing"];

const MAP: Record<string, Category> = {
  일자리: "job",
  주거: "housing",
  교육: "edu",
  교육직업훈련: "edu",
  복지문화: "welfare",
  금융복지문화: "welfare",
  참여권리: "rights",
  참여기반: "rights",

  고용창업: "job",
  주거자립: "housing",
  보육교육: "edu",
  생활안정: "welfare",
  문화환경: "welfare",
  보호돌봄: "welfare",
  행정안전: "rights",
  보건의료: "health",
  임신출산: "birth",
  농림축산어업: "farm",
};

function key(s: string): string {
  return s.replace(/[·・･•ㆍ\s]/g, "");
}

export function toCategories(raw: unknown): Category[] {
  const parts = String(raw ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

  const out = new Set<Category>();
  for (const p of parts) out.add(MAP[key(p)] ?? "etc");
  return [...out];
}
