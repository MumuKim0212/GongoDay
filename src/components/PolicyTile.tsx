import Link from "next/link";

import { CATEGORY_LABELS, type Category } from "@/lib/sources/category";
import { closedLabel, needsPeriodCheck } from "@/lib/policies/deadline";
import type { PolicyListRow } from "@/lib/policies/query";
import { scoreOf } from "@/lib/verdict/score";
import type { DecidedVerdict } from "@/lib/verdict/validate";

import {
  CategoryBadge,
  ClosedBadge,
  ErrorBadge,
  JUDGE_FAILED,
  ScoreBadge,
  SourceKicker,
  VerdictBadgeSkeleton,
} from "./badges";
import { CategoryIcon } from "./CategoryIcon";

export function PolicyTile({
  policy,
  verdict,
  judging = false,
  failed = false,
}: {
  policy: PolicyListRow;
  verdict: DecidedVerdict | null;
  judging?: boolean;
  failed?: boolean;
}) {
  const closed = closedLabel(policy);
  const dimmed = closed !== null || (verdict !== null && scoreOf(verdict) === 1);

  const facts = [
    policy.org_name,
    policy.apply_period ? `신청기간 ${policy.apply_period}` : null,
    closed === null && needsPeriodCheck(policy.apply_period, policy.apply_end) ? "기간 확인 필요" : null,
  ].filter((v): v is string => v !== null);

  const reason = failed ? JUDGE_FAILED : closed === null ? verdict?.reason : null;
  const blurb = reason ?? policy.summary ?? policy.eligibility_text ?? null;

  const category = (policy.categories[0] as Category | undefined) ?? "etc";

  return (
    <article className={`tile ${dimmed ? "bg-transparent grayscale" : ""}`}>
      <div className="tile-media">
        <CategoryIcon category={category} />

        <span className="tile-badge">
          {closed !== null ? (
            <ClosedBadge label={closed} />
          ) : failed ? (
            <ErrorBadge />
          ) : verdict ? (
            <ScoreBadge verdict={verdict} />
          ) : judging ? (
            <VerdictBadgeSkeleton />
          ) : null}
        </span>
      </div>

      <div className="tile-body">
        <div className="flex flex-wrap items-center gap-2">
          <SourceKicker source={policy.source} />
          <CategoryBadge label={CATEGORY_LABELS[category]} />
        </div>

        <Link
          href={`/policies/${policy.id}`}
          className="card-title line-clamp-2 underline-offset-2 hover:underline"
        >
          {policy.title}
        </Link>

        {facts.length > 0 ? <p className="card-body line-clamp-1">{facts.join(" · ")}</p> : null}

        {blurb ? <p className="card-body mt-auto line-clamp-2 pt-1">{blurb}</p> : null}
      </div>
    </article>
  );
}
