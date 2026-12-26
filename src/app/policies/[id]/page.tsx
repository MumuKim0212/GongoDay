import Link from "next/link";
import { notFound } from "next/navigation";
import { Fragment } from "react";

import { BackToList } from "@/components/BackToList";
import { BandPage } from "@/components/BandPage";
import { Icon } from "@/components/icons";
import { DeadlineTarget, NoEntryMark, UnjudgedMark, VerdictMark } from "@/components/marks";
import { QuoteHighlight } from "@/components/QuoteHighlight";
import { ScrapButton } from "@/components/ScrapButton";
import { Sentences, Words } from "@/components/Sentences";
import { MainHeader } from "@/components/SiteHeader";
import { SourceBlock } from "@/components/SourceBlock";
import {
  closedLabel,
  dDay,
  koreanDate,
  needsPeriodCheck,
  opensOn,
  readablePeriod,
  type Closing,
} from "@/lib/policies/deadline";
import { normalizeProfile } from "@/lib/profile/normalize";
import { CATEGORY_LABELS, type Category } from "@/lib/sources/category";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { sessionUser } from "@/lib/supabase/session";
import { locateQuote } from "@/lib/verdict/normalize";
import {
  buildProfileText,
  buildSourceText,
  sourceSections,
  type PolicySourceFields,
} from "@/lib/verdict/prompt";
import { SIGNATURE_COLUMNS, profileSignature } from "@/lib/verdict/signature";
import { scoreHint, scoreOf } from "@/lib/verdict/score";
import type { DecidedVerdict } from "@/lib/verdict/validate";

export const dynamic = "force-dynamic";

const DETAIL_COLUMNS =
  "id, source, title, summary, org_name, org_type, eligibility_text, criteria_text," +
  "support_text, income_text, etc_text, apply_period, biz_period_etc," +
  "apply_method_text, document_text, screening_text, categories, source_url, apply_end, closed_reason";

type DetailRow = PolicySourceFields & Closing & {
  id: string;
  source: "youth" | "gov24";
  org_type: string | null;
  apply_method_text: string | null;
  document_text: string | null;
  screening_text: string | null;
  categories: string[];
  source_url: string | null;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function PolicyDetailPage({ params }: PageProps<"/policies/[id]">) {
  const { id } = await params;
  if (!UUID.test(id)) notFound();

  const supabase = await createClient();
  const user = await sessionUser(supabase);
  const isMember = user !== null && !user.isAnonymous;

  const { data: profileRow } = isMember
    ? await supabase.from("profiles").select(`${SIGNATURE_COLUMNS}, nickname`).eq("id", user.id).maybeSingle()
    : { data: null };
  const row = profileRow as unknown as { nickname: string | null } | null;
  const header = <MainHeader viewer={{ isMember, nickname: row?.nickname ?? null }} />;

  const { data, error } = await supabase
    .from("policies")
    .select(DETAIL_COLUMNS)
    .eq("id", id)
    .maybeSingle();

  if (error) {
    return (
      <BandPage
        header={header}
        title="정책을 불러오지 못했습니다"
        lead={
          <p className="text-band-muted mt-3 text-[18px]">
            잠시 후 새로고침해 주세요. 수집된 데이터는 그대로 남아 있습니다.
          </p>
        }
      />
    );
  }
  if (!data) notFound();

  const policy = data as unknown as DetailRow;
  const sourceName = policy.source === "youth" ? "온통청년" : "정부24";
  const title = <Words text={policy.title} />;
  const titleSize = policy.title.length > 24 ? "text-page" : "text-hero";

  const { data: scrapRow } = user
    ? await supabase
        .from("scraps")
        .select("policy_id")
        .eq("user_id", user.id)
        .eq("policy_id", policy.id)
        .maybeSingle()
    : { data: null };

  if (closedLabel(policy) !== null) {
    const delisted = policy.closed_reason === "delisted";
    return (
      <BandPage
        header={header}
        title={title}
        titleSize={titleSize}
        lead={
          <Actions>
            {policy.source_url && !delisted ? <SourceLink href={policy.source_url} label="원문 보기" /> : null}
            {scrapRow ? <ScrapButton policyId={policy.id} scrapped /> : null}
          </Actions>
        }
        side={<DeadlineTarget label="마감" tone="fill-band-muted" />}
      >
        <Conclusion
          mark={<NoEntryMark className="size-12" />}
          title={delisted ? `${sourceName}에서 삭제된 공고입니다` : "신청 기간이 끝난 공고입니다"}
        >
          {policy.apply_end ? <p>마감일 {koreanDate(policy.apply_end)}</p> : null}
        </Conclusion>
      </BandPage>
    );
  }

  const saved = row ? normalizeProfile(row) : null;
  const profile = saved !== null && buildProfileText(saved) !== "" ? saved : null;

  const { data: verdictRow } = profile
    ? await createAdminClient()
        .from("verdicts")
        .select("verdict, decided_by, reason, quote, quote_verified, blockers, checks")
        .eq("policy_id", policy.id)
        .eq("profile_signature", profileSignature(profile))
        .maybeSingle()
    : { data: null };
  const verdict = verdictRow as unknown as DecidedVerdict | null;

  const sourceText = buildSourceText(policy);
  const sections = sourceSections(policy);
  const highlight =
    verdict?.quote && verdict.quote_verified ? locateQuote(sourceText, verdict.quote) : null;

  const guide: [string, string | null][] = [
    ["신청방법", policy.apply_method_text],
    ["구비서류", policy.document_text],
    ["심사방법", policy.screening_text],
  ];
  const hasGuide = guide.some(([, v]) => v !== null);

  const period = policy.apply_period ?? policy.biz_period_etc;
  const opens = opensOn(policy.apply_period);
  const always = !needsPeriodCheck(policy.apply_period, policy.apply_end);
  const mayApply = opens === null && (verdict === null || scoreOf(verdict) >= 3);

  const facts: [string, string | null][] = [
    ["접수 기간", period === null ? "원문에서 확인" : readablePeriod(period)],
    ["기관", policy.org_name],
    ["분야", policy.categories.map((c) => CATEGORY_LABELS[c as Category] ?? c).join(", ") || null],
    ["출처", sourceName],
  ];

  return (
    <BandPage
      header={header}
      title={title}
      titleSize={titleSize}
      lead={
        <>
          <div className="mt-3 text-[18px]">
            {policy.summary ? (
              <p className="text-band-muted line-clamp-3">
                <Words text={policy.summary} />
              </p>
            ) : null}
            <p className="mt-1 font-bold">
              {opens !== null
                ? `${koreanDate(opens)}부터 신청할 수 있습니다.`
                : policy.apply_end !== null
                  ? `${koreanDate(policy.apply_end)}까지 신청할 수 있습니다.`
                  : always
                    ? "상시 신청을 받습니다."
                    : "신청 기간은 원문에서 확인해 주세요."}
            </p>
          </div>
          <Actions>
            {policy.source_url ? (
              <SourceLink href={policy.source_url} label={mayApply ? "원문에서 신청하기" : "원문 보기"} />
            ) : null}
            <ScrapButton policyId={policy.id} scrapped={scrapRow !== null} />
            {policy.source_url ? null : (
              <p className="text-band-muted w-full">이 정책에는 원문 링크가 없습니다</p>
            )}
          </Actions>
        </>
      }
      side={
        opens !== null ? (
          <DeadlineTarget label="접수 전" tone="fill-band-muted" />
        ) : policy.apply_end !== null ? (
          <DeadlineTarget label={dDay(policy.apply_end)} />
        ) : (
          <DeadlineTarget label={always ? "상시" : "기간 확인"} tone={always ? undefined : "fill-band-muted"} />
        )
      }
    >
      {verdict ? (
        <Conclusion
          mark={<VerdictMark verdict={verdict} className="size-12" />}
          title={conclusionOf(verdict, opens !== null)}
          checks={verdict.checks}
          blockers={verdict.blockers}
        >
          {verdict.reason ? (
            <p>
              <Sentences text={verdict.reason} />
            </p>
          ) : null}
          {scoreOf(verdict) === 2 ? <p className="mt-1">{scoreHint(verdict)}</p> : null}
          {verdict.quote_verified && highlight === null ? (
            <p className="text-small mt-1">근거를 원문에서 찾지 못했습니다. 원문이 갱신되었을 수 있습니다.</p>
          ) : null}
        </Conclusion>
      ) : profile === null ? (
        <Conclusion mark={<UnjudgedMark sign="?" className="size-12" />} title="신청할 수 있는지 확인해 보세요">
          <p>{isMember ? "" : "로그인하고 "}내 조건을 입력하면 신청할 수 있는지 판정합니다.</p>
          <Link
            href={isMember ? "/profile" : "/login?redirect=/profile"}
            className="btn btn-primary mt-4"
          >
            {isMember ? "내 조건 입력하기" : "로그인하고 조건 넣기"}
          </Link>
        </Conclusion>
      ) : (
        <Conclusion mark={<UnjudgedMark sign="?" className="size-12" />} title="아직 판정하지 않은 공고입니다">
          <p>
            <BackToList className="text-link">공고 목록</BackToList>
            에서 이 공고가 있는 페이지를 열면 함께 판정됩니다.
          </p>
        </Conclusion>
      )}

      <div className="mt-10 flex flex-wrap items-start gap-x-16 gap-y-10 px-2 md:mt-14 md:px-0">
        <div className="min-w-0 flex-[999_1_520px]">
          <section>
            <h2 className="text-title">공고 원문</h2>
            {highlight !== null ? (
              <p className="text-small text-muted mt-1">표시된 문장이 판정 근거로 인용된 문장입니다</p>
            ) : null}
            <div id="evidence" className="mt-4 md:mt-5">
              <QuoteHighlight sections={sections} range={highlight} />
            </div>
          </section>

          <section id="guide" className="mt-8 md:mt-10">
            <h2 className="text-title">신청 안내</h2>
            <div className="mt-4 md:mt-5">
              {hasGuide ? (
                guide.map(([label, value]) =>
                  value === null ? null : (
                    <SourceBlock key={label} label={label}>
                      <Words text={dropEchoedLabel(label, value)} />
                    </SourceBlock>
                  ),
                )
              ) : (
                <p className="text-muted">
                  이 정책에는 신청 안내가 제공되지 않습니다. 원문에서 확인해 주세요.
                </p>
              )}
            </div>
          </section>
        </div>

        <dl className="grid flex-[1_1_260px] grid-cols-[72px_minmax(0,1fr)] gap-x-3 gap-y-4 leading-normal tabular-nums md:pt-3">
          {facts.map(([label, value]) =>
            value === null ? null : (
              <Fragment key={label}>
                <dt className="text-faint">{label}</dt>
                <dd>
                  <Words text={value} />
                </dd>
              </Fragment>
            ),
          )}
        </dl>
      </div>
    </BandPage>
  );
}

const COUNTS = ["", "한", "두", "세", "네"];

function conclusionOf(verdict: DecidedVerdict, notOpenYet: boolean): React.ReactNode {
  const score = scoreOf(verdict);
  if (score === 5) return notOpenYet ? "신청 자격이 맞습니다" : "바로 신청할 수 있습니다";
  if (score === 2) return "원문을 확인해 주세요";
  if (score === 1) return "신청 대상이 아닙니다";
  return (
    <>
      {COUNTS[verdict.checks.length]} 가지만 맞으면
      <br />
      신청할 수 있습니다
    </>
  );
}

function dropEchoedLabel(label: string, text: string): string {
  const [first, ...rest] = text.split("\n");
  const head = first.replace(/^[^\p{L}\p{N}]+/u, "").replace(/[\s:：]+$/u, "");
  if (head !== label) return text;
  const body = rest.join("\n").trimStart();
  return body === "" ? text : body;
}

function Actions({ children }: { children: React.ReactNode }) {
  return <div className="mt-6 flex flex-wrap items-center gap-3 empty:hidden md:mt-8">{children}</div>;
}

function SourceLink({ href, label }: { href: string; label: string }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="btn btn-pencil btn-xl pl-6 text-[18px]"
    >
      {label}
      <Icon name="external" weight={2.6} />
    </a>
  );
}

function Conclusion({
  mark,
  title,
  children,
  checks = [],
  blockers = [],
}: {
  mark: React.ReactNode;
  title: React.ReactNode;
  children: React.ReactNode;
  checks?: string[];
  blockers?: string[];
}) {
  return (
    <section className="card flex flex-wrap items-center gap-x-12 gap-y-4 p-5 md:gap-y-6 md:p-8">
      <div className="flex min-w-0 flex-[1_1_380px] items-start gap-4 md:gap-5">
        {mark}
        <div className="min-w-0">
          <h2 className="text-title leading-[1.4]">{title}</h2>
          <div className="text-muted mt-2 text-[17px] text-balance">{children}</div>
        </div>
      </div>
      {checks.length + blockers.length > 0 ? (
        <ul className="divide-divider min-w-0 flex-[1_1_440px] divide-y">
          {checks.map((c) => (
            <Condition key={c} dot="border-accent-ink">
              {c}
            </Condition>
          ))}
          {blockers.map((b) => (
            <Condition key={b} dot="border-mark">
              {b}
            </Condition>
          ))}
        </ul>
      ) : null}
    </section>
  );
}

function Condition({ dot, children }: { dot: string; children: string }) {
  return (
    <li className="flex gap-4 py-4 text-[18px] leading-normal font-semibold">
      <span aria-hidden className={`mt-[7px] size-3.5 shrink-0 rounded-full border-4 ${dot}`} />
      <span className="min-w-0 text-balance">
        <Words text={children} />
      </span>
    </li>
  );
}
