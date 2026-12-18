import { scoreHint, scoreLabel, type Score } from "@/lib/verdict/score";
import type { Verdict } from "@/lib/verdict/validate";

export function SourceKicker({ source }: { source: "youth" | "gov24" }) {
  return <span className="card-kicker">{source === "youth" ? "온통청년" : "정부24"}</span>;
}

const SCORE_TAG: Record<Score, string> = {
  5: "tag-solid",
  4: "tag-accent",
  3: "tag-accent-2",
  2: "tag-neutral",
  1: "tag-quiet",
};

export function ScoreBadge({
  score,
  checkCount,
  verdict,
  reason,
}: {
  score: Score;
  checkCount: number;
  verdict: Verdict;
  reason: string | null;
}) {
  const hint = scoreHint(verdict, reason, score);
  return (
    <button type="button" className={`tag group relative shrink-0 ${SCORE_TAG[score]}`}>
      <span className="tabular-nums font-semibold" aria-hidden>
        {score}점.
      </span>
      <span className="sr-only">5점 만점에 {score}점 — </span>
      {scoreLabel(score, checkCount)}
      <span
        aria-hidden
        className="pointer-events-none absolute top-full right-0 z-20 mt-1.5 w-max max-w-[220px] rounded-sm bg-[var(--ink)] px-2 py-1.5 text-left text-micro whitespace-normal text-[var(--paper)] opacity-0 transition-opacity group-hover:opacity-100 group-focus:opacity-100"
      >
        {hint}
      </span>
    </button>
  );
}

export function ErrorBadge({ reason }: { reason: string | null }) {
  return (
    <button type="button" className="tag group relative shrink-0 tag-danger">
      판정 에러
      <span
        aria-hidden
        className="pointer-events-none absolute top-full right-0 z-20 mt-1.5 w-max max-w-[220px] rounded-sm bg-[var(--ink)] px-2 py-1.5 text-left text-micro whitespace-normal text-[var(--paper)] opacity-0 transition-opacity group-hover:opacity-100 group-focus:opacity-100"
      >
        {reason ?? "서버 오류로 적합도 판정에 실패했습니다."}
      </span>
    </button>
  );
}

export function VerdictBadgeSkeleton() {
  return (
    <span aria-hidden className="tag tag-neutral w-20 shrink-0 animate-pulse">
      &nbsp;
    </span>
  );
}

export function CategoryBadge({ label }: { label: string }) {
  return <span className="tag tag-neutral">{label}</span>;
}
