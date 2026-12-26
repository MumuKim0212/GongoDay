import Link from "next/link";

import { closedLabel, closesSoon, dDay, deadlineText } from "@/lib/policies/deadline";
import type { PolicyListRow } from "@/lib/policies/query";
import { scoreHint, scoreOf } from "@/lib/verdict/score";
import type { DecidedVerdict } from "@/lib/verdict/validate";

import { Checks } from "./Checks";
import { NoEntryMark, PendingMark, UnjudgedMark, VerdictMark } from "./marks";
import { ScrapButton } from "./ScrapButton";
import { Sentences, Words } from "./Sentences";

const JUDGE_FAILED = "서버 오류로 적합도 판정에 실패했습니다.";

const MARK = "size-7.5 md:size-9";

// plain: no conditions to judge with. judging: verdicts are still arriving, so a card must keep its height.
export type Phase = "plain" | "judging" | "unjudged" | "settled";

export function PolicyCard({
  policy,
  verdict,
  phase,
  failed,
  scrapped,
}: {
  policy: PolicyListRow;
  verdict: DecidedVerdict | null;
  phase: Phase;
  failed: boolean;
  scrapped: boolean;
}) {
  const checks = phase === "settled" ? (verdict?.checks ?? []) : [];
  const text = verdict
    ? verdict.reason || scoreHint(verdict)
    : failed
      ? JUDGE_FAILED
      : (policy.summary ?? policy.eligibility_text ?? "");

  return (
    <article className="bg-surface relative flex h-full gap-3.5 px-4 py-5 md:gap-5 md:py-6 md:pr-6 md:pl-7">
      {phase === "plain" ? null : verdict ? (
        <VerdictMark verdict={verdict} className={MARK} />
      ) : phase === "judging" ? (
        <PendingMark className={MARK} />
      ) : (
        <UnjudgedMark className={MARK} />
      )}

      <div
        className={`min-w-0 flex-1 ${checks.length > 0 ? "lg:grid lg:grid-cols-2 lg:grid-rows-[auto_1fr] lg:gap-x-10 lg:pr-10" : ""}`}
      >
        <div>
          <TitleLink policy={policy} className={`text-item pr-9 ${checks.length > 0 ? "lg:pr-0" : ""}`} />
          <p
            className={`text-body text-muted mt-1 text-balance ${
              phase === "judging" ? "line-clamp-2 min-h-[2lh]" : phase === "settled" ? "" : "line-clamp-2"
            }`}
          >
            {phase === "settled" ? <Sentences text={text} /> : <Words text={text} />}
          </p>
        </div>

        {checks.length > 0 ? <Checks checks={checks} className="mt-3 lg:row-span-2 lg:mt-1" /> : null}

        <p className="text-micro text-faint mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 self-start tabular-nums">
          {closesSoon(policy.apply_end) ? (
            <span className="bg-pencil text-pencil-ink rounded-sm px-2 text-[15px] font-extrabold">
              {dDay(policy.apply_end)}
            </span>
          ) : null}
          <strong className="text-ink text-[15px] font-bold">
            {deadlineText(policy.apply_period, policy.apply_end)}
          </strong>
          {policy.org_name ? <span>{policy.org_name}</span> : null}
        </p>
      </div>

      <div className="absolute top-2 right-1 z-10 md:top-4 md:right-3">
        <ScrapButton policyId={policy.id} scrapped={scrapped} title={policy.title} />
      </div>
    </article>
  );
}

// For a policy that is only worth a look: no condition stated, not for this person, or closed.
export function QuietCard({
  policy,
  verdict,
  scrapped,
}: {
  policy: PolicyListRow;
  verdict: DecidedVerdict | null;
  scrapped: boolean;
}) {
  const closed = closedLabel(policy);
  const ineligible = verdict !== null && scoreOf(verdict) === 1;

  return (
    <article className="border-divider-strong relative flex gap-3.5 border-t pt-4 md:gap-4 md:pt-5">
      {closed !== null ? (
        <NoEntryMark className="size-7" />
      ) : verdict ? (
        <VerdictMark verdict={verdict} className="size-7" />
      ) : null}

      <div className="min-w-0 flex-1">
        <TitleLink policy={policy} className={`text-sub ${scrapped ? "pr-9" : ""}`} />

        {closed !== null ? (
          <p className="text-small text-muted">
            {policy.closed_reason === "delisted" ? "원문에서 삭제된 공고입니다." : "신청 기간이 끝난 공고입니다."}
          </p>
        ) : verdict ? (
          <>
            <p className="text-small text-muted text-balance">
              <Sentences text={verdict.reason || scoreHint(verdict)} />
            </p>
            {verdict.blockers.map((b) => (
              <p key={b} className="text-small text-muted text-balance">
                <Words text={b} />
              </p>
            ))}
            {ineligible ? (
              <Link href="/profile" className="link relative z-10">
                내 조건 고치기
              </Link>
            ) : policy.source_url ? (
              <a href={policy.source_url} target="_blank" rel="noopener noreferrer" className="link relative z-10">
                원문 보기
              </a>
            ) : null}
          </>
        ) : null}
      </div>

      {scrapped ? (
        <div className="absolute top-1 right-0 z-10">
          <ScrapButton policyId={policy.id} scrapped title={policy.title} />
        </div>
      ) : null}
    </article>
  );
}

// The link covers the whole card, so a finger does not have to hit the words.
function TitleLink({ policy, className }: { policy: PolicyListRow; className: string }) {
  return (
    <h3 className={className}>
      <Link href={`/policies/${policy.id}`} className="after:absolute after:inset-0">
        <Words text={policy.title} />
      </Link>
    </h3>
  );
}
