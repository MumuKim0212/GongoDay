import Link from "next/link";

import { CATEGORY_LABELS, type Category } from "@/lib/sources/category";
import { needsPeriodCheck } from "@/lib/policies/deadline";
import type { PolicyListRow } from "@/lib/policies/query";
import { scoreOf } from "@/lib/verdict/score";
import type { DecidedVerdict } from "@/lib/verdict/validate";

import { CategoryBadge, ErrorBadge, ScoreBadge, SourceKicker, VerdictBadgeSkeleton } from "./badges";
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
  const score = verdict ? scoreOf(verdict) : null;
  const dimmed = score === 1;

  const facts = [
    policy.org_name,
    policy.apply_period ? `신청기간 ${policy.apply_period}` : null,
    needsPeriodCheck(policy.apply_period, policy.apply_end) ? "기간 확인 필요" : null,
  ].filter((v): v is string => v !== null);

  const blurb = verdict?.reason ?? policy.summary ?? policy.eligibility_text ?? null;

  const category = (policy.categories[0] as Category | undefined) ?? "etc";

  return (
    <article className={`tile ${dimmed ? "opacity-60" : ""}`}>
      <div className="tile-media">
        <CategoryIcon category={category} />

        <span className="tile-badge">
          {failed ? (
            <ErrorBadge reason={verdict?.reason ?? null} />
          ) : verdict && score ? (
            <ScoreBadge
              score={score}
              checkCount={verdict.checks.length}
              verdict={verdict.verdict}
              reason={verdict.reason}
            />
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
