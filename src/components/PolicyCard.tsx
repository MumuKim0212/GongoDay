import Link from "next/link";

import { CATEGORY_LABELS, type Category } from "@/lib/sources/category";
import { closedLabel, needsPeriodCheck } from "@/lib/policies/deadline";
import type { PolicyListRow } from "@/lib/policies/query";
import { normalize } from "@/lib/verdict/normalize";
import { scoreHint, scoreOf } from "@/lib/verdict/score";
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

export function PolicyCard({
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

  return (
    <article className={`card gap-1.5 ${dimmed ? "bg-transparent grayscale" : "elev-sm"}`}>
      <div className="flex items-start justify-between gap-4">
        <SourceKicker source={policy.source} />

        {closed !== null ? (
          <ClosedBadge label={closed} />
        ) : failed ? (
          <ErrorBadge />
        ) : verdict ? (
          <ScoreBadge verdict={verdict} />
        ) : judging ? (
          <VerdictBadgeSkeleton />
        ) : null}
      </div>

      <Link href={`/policies/${policy.id}`} className="card-title underline-offset-2 hover:underline">
        {policy.title}
      </Link>

      {facts.length > 0 ? <p className="card-body">{facts.join(" · ")}</p> : null}

      {policy.categories.length > 0 ? (
        <div className="card-meta flex-wrap">
          {policy.categories.slice(0, 3).map((c) => (
            <CategoryBadge key={c} label={CATEGORY_LABELS[c as Category] ?? c} />
          ))}
        </div>
      ) : null}

      {failed ? (
        <p className="card-body">{JUDGE_FAILED}</p>
      ) : verdict && closed === null ? (
        <VerdictDetail verdict={verdict} />
      ) : (
        <p className="card-body line-clamp-2">{policy.summary ?? policy.eligibility_text ?? ""}</p>
      )}
    </article>
  );
}

function VerdictDetail({ verdict }: { verdict: DecidedVerdict }) {
  const shownQuote = verdict.quote && verdict.quote_verified ? verdict.quote : null;
  const quoteText = shownQuote === null ? "" : normalize(shownQuote).text;
  const blockers = verdict.blockers.filter((b) => !quoteText.includes(normalize(b).text));
  const checks = verdict.checks.filter((c) => !quoteText.includes(normalize(c).text));

  return (
    <div className="mt-0.5 flex flex-col gap-1.5">
      {verdict.reason ? <p className="text-compact">{verdict.reason}</p> : null}

      {shownQuote ? (
        <blockquote className="border-l-2 border-[var(--divider)] pl-2 text-micro text-muted">
          {shownQuote}
        </blockquote>
      ) : null}

      {checks.length > 0 ? (
        <div className="rounded-sm bg-[var(--paper)] p-2">
          <p className="text-micro font-semibold">확인이 필요한 것</p>
          <ul className="mt-1 flex flex-col gap-0.5">
            {checks.map((c) => (
              <li key={c} className="text-micro text-muted">
                · {c}
              </li>
            ))}
          </ul>
        </div>
      ) : scoreOf(verdict) === 2 ? (
        <p className="text-micro text-muted">{scoreHint(verdict)}</p>
      ) : null}

      {blockers.length > 0 ? (
        <ul className="flex flex-col gap-0.5">
          {blockers.map((b) => (
            <li key={b} className="text-micro text-muted">
              · {b}
            </li>
          ))}
        </ul>
      ) : null}

      {verdict.verdict === "ineligible" && verdict.decided_by === "code" ? (
        <p className="text-micro text-muted">
          해당하는 조건이 있다면{" "}
          <Link href="/profile" className="text-accent-ink underline underline-offset-2">
            내 조건
          </Link>
          에 추가해 보세요.
        </p>
      ) : null}
    </div>
  );
}
