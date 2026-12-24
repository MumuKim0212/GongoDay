import { QUOTE_NOT_FOUND, UNREADABLE, type DecidedVerdict, type Verdict } from "./validate";

export type Score = 1 | 2 | 3 | 4 | 5;

export function scoreOf(v: { verdict: Verdict; checks: string[] }): Score {
  if (v.verdict === "eligible") return 5;
  if (v.verdict === "ineligible") return 1;
  if (v.checks.length === 0) return 2;
  return v.checks.length === 1 ? 4 : 3;
}

export const SCORE_LABELS: Record<Score, string> = {
  5: "신청 가능",
  4: "확인 1개",
  3: "확인 2개 이상",
  2: "조건 미기재",
  1: "아님",
};

const SCORE_HINTS: Record<Score, string> = {
  5: "원문 근거로 자격을 충족합니다.",
  4: "아래 한 가지만 확인하면 신청 여부가 갈립니다.",
  3: "아래 항목을 확인해야 신청 여부가 갈립니다.",
  2: "원문에 자격 조건이 적혀 있지 않습니다. 제한이 없어서일 수도, 원문에 빠졌을 수도 있으니 원문을 확인하세요.",
  1: "원문 근거로 자격을 충족하지 않습니다.",
};

const VERDICT_LABEL: Record<Verdict, string> = {
  eligible: "적합",
  unclear: "애매",
  ineligible: "부적합",
};

// Score 2 covers two cases: the source states no condition, or no answer was reached.
function isHeld(v: DecidedVerdict): boolean {
  if (scoreOf(v) !== 2) return false;
  return v.decided_by === "code" || v.reason === QUOTE_NOT_FOUND || v.reason === UNREADABLE;
}

export function scoreLabel(v: DecidedVerdict): string {
  if (isHeld(v)) return "판정 보류";
  const score = scoreOf(v);
  return score === 3 ? `확인 ${v.checks.length}개` : SCORE_LABELS[score];
}

export function scoreHint(v: DecidedVerdict): string {
  return isHeld(v) ? "판정을 끝내지 못했습니다. 원문을 직접 확인하세요." : SCORE_HINTS[scoreOf(v)];
}

export function badgeHint(v: DecidedVerdict): string {
  return `${VERDICT_LABEL[v.verdict]}. ${v.reason ?? scoreHint(v)}`;
}
