import type { Verdict } from "./validate";

export type Score = 1 | 2 | 3 | 4 | 5;

export function scoreOf(v: { verdict: Verdict; checks: string[] }): Score {
  if (v.verdict === "eligible") return 5;
  if (v.verdict === "ineligible") return 1;
  if (v.checks.length === 0) return 2;
  return v.checks.length === 1 ? 4 : 3;
}

export function scoreLabel(score: Score, checkCount: number): string {
  switch (score) {
    case 5:
      return "신청 가능";
    case 4:
      return "확인 1개";
    case 3:
      return `확인 ${checkCount}개`;
    case 2:
      return "조건 미기재";
    case 1:
      return "아님";
  }
}

export const SCORE_HINTS: Record<Score, string> = {
  5: "원문 근거로 자격을 충족합니다.",
  4: "아래 한 가지만 확인하면 신청 여부가 갈립니다.",
  3: "아래 항목을 확인해야 신청 여부가 갈립니다.",
  2: "원문에 자격 조건이 적혀 있지 않습니다. 제한이 없어서일 수도, 원문에 빠졌을 수도 있으니 원문을 확인하세요.",
  1: "원문 근거로 자격을 충족하지 않습니다.",
};

export const VERDICT_LABEL: Record<Verdict, string> = {
  eligible: "적합",
  unclear: "애매",
  ineligible: "부적합",
};

export function scoreHint(verdict: Verdict, reason: string | null, score: Score): string {
  return `${VERDICT_LABEL[verdict]}. ${reason ?? SCORE_HINTS[score]}`;
}
