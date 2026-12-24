import Link from "next/link";
import { notFound } from "next/navigation";

import { BackToList } from "@/components/BackToList";
import { CategoryBadge, ScoreBadge } from "@/components/badges";
import { QuoteHighlight } from "@/components/QuoteHighlight";
import { ScrapButton } from "@/components/ScrapButton";
import { closedLabel, type Closing } from "@/lib/policies/deadline";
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
import { scoreHint } from "@/lib/verdict/score";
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
  const { data, error } = await supabase
    .from("policies")
    .select(DETAIL_COLUMNS)
    .eq("id", id)
    .maybeSingle();

  if (error) {
    return (
      <Shell>
        <Notice
          title="정책을 불러오지 못했습니다"
          body="잠시 후 새로고침해 주세요. 수집된 데이터는 그대로 남아 있습니다."
        />
      </Shell>
    );
  }
  if (!data) notFound();

  const policy = data as unknown as DetailRow;
  const sourceName = policy.source === "youth" ? "온통청년" : "정부24";

  const user = await sessionUser(supabase);
  const isMember = user !== null && !user.isAnonymous;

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
      <Shell>
        <Notice
          title={delisted ? `${sourceName}에서 삭제된 공고입니다` : "신청 기간이 끝난 공고입니다"}
          body={policy.apply_end ? `${policy.title} · 마감일 ${policy.apply_end}` : policy.title}
        />
        <div className="flex flex-wrap items-center gap-2">
          {policy.source_url && !delisted ? <SourceLink href={policy.source_url} /> : null}
          {scrapRow ? <ScrapButton policyId={policy.id} scrapped /> : null}
        </div>
      </Shell>
    );
  }

  const { data: profileRow } = isMember
    ? await supabase.from("profiles").select(SIGNATURE_COLUMNS).eq("id", user.id).maybeSingle()
    : { data: null };
  const saved = profileRow ? normalizeProfile(profileRow) : null;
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

  return (
    <Shell>
      <header>
        <div className="flex items-start justify-between gap-4">
          <h1 className="text-title">{policy.title}</h1>
          {verdict ? <ScoreBadge verdict={verdict} /> : null}
        </div>

        <p className="text-small text-muted mt-2">
          {[sourceName, policy.org_name].filter(Boolean).join(" · ")}
        </p>

        {policy.categories.length > 0 ? (
          <div className="mt-2 flex flex-wrap gap-1.5">
            {policy.categories.map((c) => (
              <CategoryBadge key={c} label={CATEGORY_LABELS[c as Category] ?? c} />
            ))}
          </div>
        ) : null}
      </header>

      <section className="mt-4 flex flex-wrap items-center gap-2">
        {policy.source_url ? (
          <SourceLink href={policy.source_url} />
        ) : (
          <span className="text-micro text-muted">이 정책에는 원문 링크가 없습니다</span>
        )}

        <ScrapButton policyId={policy.id} scrapped={scrapRow !== null} />
      </section>

      <hr className="border-divider mt-5 border-t" />

      <section className="card elev-sm mt-5">
        <div className="card-kicker">판정 근거</div>
        {verdict ? (
          <>
            {verdict.reason ? <p className="text-compact">{verdict.reason}</p> : null}
            <p className="text-micro text-muted">{scoreHint(verdict)}</p>

            {verdict.checks.length > 0 ? (
              <div className="rounded-sm bg-[var(--paper)] p-3">
                <p className="text-compact font-semibold">확인이 필요한 것</p>
                <ul className="mt-1 flex flex-col gap-0.5">
                  {verdict.checks.map((c) => (
                    <li key={c} className="text-compact">
                      · {c}
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
            {verdict.blockers.length > 0 ? (
              <ul className="flex flex-col gap-0.5">
                {verdict.blockers.map((b) => (
                  <li key={b} className="text-micro text-muted">
                    · {b}
                  </li>
                ))}
              </ul>
            ) : null}
            {verdict.quote_verified && highlight === null ? (
              <p className="text-micro text-muted">
                근거를 원문에서 찾지 못했습니다. 원문이 갱신되었을 수 있습니다.
              </p>
            ) : null}
          </>
        ) : profile === null ? (
          <p className="text-compact">
            <Link
              href={isMember ? "/profile" : "/login?redirect=/profile"}
              className="text-accent-ink underline underline-offset-2"
            >
              {isMember ? "내 조건" : "로그인"}
            </Link>
            {isMember ? "을" : "하고 내 조건을"} 입력하면 신청할 수 있는지 판정합니다.
          </p>
        ) : (
          <p className="text-compact">
            아직 판정하지 않은 정책입니다.{" "}
            <BackToList className="text-accent-ink underline underline-offset-2">
              목록
            </BackToList>
            에서 이 정책이 있는 페이지를 열면 함께 판정됩니다.
          </p>
        )}
      </section>

      <section id="evidence" className="mt-6">
        <QuoteHighlight sections={sections} range={highlight} />
      </section>

      <hr className="border-divider mt-6 border-t" />

      <section id="guide" className="mt-6">
        <h2 className="text-sub">신청 안내</h2>
        <div className="text-compact mt-2">
          {hasGuide ? (
            <dl className="flex flex-col gap-4">
              {guide.map(([label, value]) =>
                value === null ? null : (
                  <div key={label}>
                    <dt className="text-micro text-muted">{label}</dt>
                    <dd className="mt-0.5 leading-[1.7] break-words whitespace-pre-wrap">
                      {dropEchoedLabel(label, value)}
                    </dd>
                  </div>
                ),
              )}
            </dl>
          ) : (
            <p className="text-muted">
              이 정책에는 신청 안내가 제공되지 않습니다. 원문에서 확인해 주세요.
            </p>
          )}
        </div>
      </section>
    </Shell>
  );
}

function dropEchoedLabel(label: string, text: string): string {
  const [first, ...rest] = text.split("\n");
  const head = first.replace(/^[^\p{L}\p{N}]+/u, "").replace(/[\s:：]+$/u, "");
  if (head !== label) return text;
  const body = rest.join("\n").trimStart();
  return body === "" ? text : body;
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <main className="max-w-read mx-auto w-full px-4 py-8">
      <BackToList className="btn btn-ghost px-0">← 목록으로</BackToList>
      <div className="mt-3">{children}</div>
    </main>
  );
}

function SourceLink({ href }: { href: string }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className="btn btn-secondary">
      원문 보기 ↗
    </a>
  );
}

function Notice({ title, body }: { title: string; body: string }) {
  return (
    <div className="py-8">
      <p className="text-sub">{title}</p>
      <p className="text-small text-muted mt-1">{body}</p>
    </div>
  );
}
