import Image from "next/image";
import Link from "next/link";
import { Fragment } from "react";

import { ListControls } from "@/components/ListControls";
import { Pager } from "@/components/Pager";
import { PolicyList } from "@/components/PolicyList";
import { ViewToggle } from "@/components/ViewToggle";
import { normalizeProfile } from "@/lib/profile/normalize";
import { CODE_LABELS } from "@/lib/profile/schema";
import { CATEGORIES, DEFAULT_CATEGORIES, type Category } from "@/lib/sources/category";
import { SIDO_NAMES } from "@/lib/sources/region";
import { PAGE_SIZE, defaultFilters, fetchPolicies, type ListFilters } from "@/lib/policies/query";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { lastFullSync } from "@/lib/sync/last-full";
import type { Profile } from "@/lib/verdict/gate";
import { SIGNATURE_COLUMNS, profileSignature } from "@/lib/verdict/signature";
import type { DecidedVerdict } from "@/lib/verdict/validate";

export const dynamic = "force-dynamic";

type Search = Record<string, string | string[] | undefined>;

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? null;

export default async function Home({ searchParams }: { searchParams: Promise<Search> }) {
  const sp = await searchParams;
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  const { data: profileRow } = user
    ? await supabase
        .from("profiles")
        .select(`${SIGNATURE_COLUMNS}, interests`)
        .eq("id", user.id)
        .maybeSingle()
    : { data: null };

  const row = profileRow as unknown as { interests: string[] } | null;
  const profile = row ? { ...normalizeProfile(row), interests: row.interests } : null;
  const isLoggedIn = user !== null && !user.is_anonymous;

  const scrapsOnly = one(sp.scrap) === "1";
  const { data: scrapRows } = scrapsOnly && user
    ? await supabase.from("scraps").select("policy_id").eq("user_id", user.id)
    : { data: null };

  const filters: ListFilters = {
    ...defaultFilters(),
    scrapPolicyIds: scrapsOnly ? (scrapRows ?? []).map((r) => r.policy_id as string) : null,
    birthYear: profile?.birth_year ?? null,
    regionSido: profile?.region_sido ?? null,
    regionSigungu: profile?.region_sigungu ?? null,
    categories: parseCategories(one(sp.cat), profile?.interests),
    q: one(sp.q),
    page: Math.max(1, Number.parseInt(one(sp.page) ?? "1", 10) || 1),
  };

  const signature = profile === null ? null : profileSignature(profile);

  const { rows, filteredCount, totalCount, error } = await fetchPolicies(supabase, filters);
  const [verdicts, syncedAt] = await Promise.all([
    fetchVerdicts(signature, rows.map((r) => r.id)),
    lastFullSync(supabase),
  ]);

  const lastPage = Math.max(1, Math.ceil(filteredCount / PAGE_SIZE));

  return (
    <>
      <header className="bg-bg/85 border-divider sticky top-0 z-10 border-b backdrop-blur-sm">
        <div className="mx-auto flex w-full max-w-page items-center justify-between gap-3 px-4 py-2">
          <span className="flex items-center gap-2">
            <Image src="/logo.svg" alt="" width={28} height={28} priority />
            <span className="text-section">오늘공고</span>
          </span>
          <Link
            href={isLoggedIn ? "/profile" : "/login?redirect=/profile"}
            className={isLoggedIn && profile ? "btn btn-secondary" : "btn btn-primary"}
          >
            {!isLoggedIn ? "로그인" : profile ? "내 조건 수정" : "내 조건 입력하기"}
          </Link>
        </div>
      </header>

      <main className="mx-auto w-full max-w-page px-4 pt-12 pb-8">
        <div className="mx-auto max-w-read text-center">
          <h1 className="text-display sm:text-hero text-balance">
            오늘, <strong className="font-extrabold">내가 신청할 수 있는</strong> 공고만
          </h1>

          <p className="text-sub text-muted mt-4 font-normal text-balance">
            조건을 한 번 넣어두면 지원정책을 한 곳에서 걸러 보여줍니다.
          </p>
        </div>

        <p className="text-small text-muted mt-4 text-center">
          <span className="tag tag-accent tabular-nums">
            1차 조건 통과 <strong>{filteredCount.toLocaleString()}</strong>건 / 전체{" "}
            {totalCount.toLocaleString()}건
          </span>
        </p>

        <div className="mt-8 flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-title">공고 둘러보기</h2>
          <ViewToggle />
        </div>

        <section className="card mt-3 p-4 sm:p-5">
          <ListControls
            key={filters.q ?? ""}
            categories={filters.categories}
            q={filters.q}
            scrapsOnly={scrapsOnly}
          />
          <ConditionDetails conditions={profile ? profileConditions(profile) : null} />
        </section>

        <section className="mt-5">
          {error ? (
            <EmptyState
              title="목록을 불러오지 못했습니다"
              body="잠시 후 새로고침해 주세요. 수집된 데이터는 그대로 남아 있습니다."
            />
          ) : rows.length > 0 ? (
            <PolicyList
              key={rows.map((r) => r.id).join(",")}
              rows={rows}
              initialVerdicts={verdicts}
              signature={signature}
              hasSession={user !== null}
              hasProfile={profile !== null}
            />
          ) : scrapsOnly ? (
            <EmptyState
              title="스크랩한 정책이 없습니다"
              body="정책 상세 화면에서 ☆ 스크랩을 누르면 여기에 모입니다."
            />
          ) : filters.q ? (
            <EmptyState
              title="검색 결과가 없습니다"
              body="검색어를 지우거나 다른 말로 바꿔 보세요."
            />
          ) : totalCount === 0 ? (
            <EmptyState
              title="아직 수집된 정책이 없습니다"
              body="정책은 매시간 자동으로 받아옵니다. 잠시 후 새로고침해 주세요."
            />
          ) : (
            <EmptyState
              title="이 조건에 맞는 정책이 없습니다"
              body="분야를 더 켜면 걸러진 정책도 볼 수 있습니다."
            />
          )}
        </section>

        {lastPage > 1 && rows.length > 0 ? <Pager page={filters.page} lastPage={lastPage} /> : null}

        <SyncFooter at={latestOf(syncedAt)} />
      </main>
    </>
  );
}

function SyncFooter({ at }: { at: string | null }) {
  if (at === null) return null;

  return <footer className="text-micro text-muted mt-8">마지막 공고 갱신시간 — {at}</footer>;
}

function latestOf(at: { youth: string | null; gov24: string | null }): string | null {
  const times = [at.youth, at.gov24].filter((v): v is string => v !== null);
  if (times.length === 0) return null;

  const latest = new Date(Math.max(...times.map((t) => new Date(t).getTime())));
  const zone = { timeZone: "Asia/Seoul" } as const;
  const hhmm = latest.toLocaleTimeString("ko-KR", {
    ...zone,
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });

  const day = latest.toLocaleDateString("ko-KR", zone);
  return day === new Date().toLocaleDateString("ko-KR", zone) ? hhmm : `${day} ${hhmm}`;
}

function parseCategories(raw: string | null, interests: string[] | undefined): Category[] {
  if (raw === "none") return [];
  const source = raw ? raw.split(",") : (interests ?? DEFAULT_CATEGORIES);
  const valid = source.filter((c): c is Category => (CATEGORIES as readonly string[]).includes(c));
  return valid.length > 0 ? valid : DEFAULT_CATEGORIES;
}

async function fetchVerdicts(
  signature: string | null,
  policyIds: string[],
): Promise<Record<string, DecidedVerdict>> {
  if (signature === null || policyIds.length === 0) return {};

  const { data } = await createAdminClient()
    .from("verdicts")
    .select("policy_id, verdict, decided_by, reason, quote, quote_verified, blockers, checks")
    .eq("profile_signature", signature)
    .in("policy_id", policyIds);

  const out: Record<string, DecidedVerdict> = {};
  for (const row of data ?? []) {
    const { policy_id, ...v } = row as unknown as { policy_id: string } & DecidedVerdict;
    out[policy_id] = v;
  }
  return out;
}

function ConditionDetails({ conditions }: { conditions: Condition[] | null }) {
  return (
    <details className="group flex flex-col">
      <summary className="btn btn-ghost order-2 list-none self-end [&::-webkit-details-marker]:hidden">
        상세보기
        <span aria-hidden className="transition-transform group-open:rotate-180">
          ▾
        </span>
      </summary>

      <div className="order-1 hidden pb-2 group-open:block">
        <p className="card-kicker">내 조건</p>

        {conditions === null ? (
          <p className="text-compact text-muted mt-2">
            아직 없습니다. 오른쪽 위 <strong className="text-[var(--ink)]">내 조건 입력하기</strong>
            로 생년과 사는 곳만 넣어도 목록이 좁혀집니다.
          </p>
        ) : conditions.length === 0 ? (
          <p className="text-compact text-muted mt-2">
            비어 있습니다. 생년이나 사는 곳을 채우면 그때부터 조건으로 걸러집니다.
          </p>
        ) : (
          <dl className="mt-2 grid gap-x-4 gap-y-2 sm:grid-cols-[auto_1fr]">
            {conditions.map((c) => (
              <Fragment key={c.label}>
                <dt className="text-small text-muted">{c.label}</dt>
                <dd className="flex flex-wrap gap-1.5">
                  {c.values.map((v) => (
                    <span key={v} className="tag tag-neutral">
                      {v}
                    </span>
                  ))}
                </dd>
              </Fragment>
            ))}
          </dl>
        )}
      </div>
    </details>
  );
}

type Condition = { label: string; values: string[] };

function profileConditions(profile: Profile): Condition[] {
  const labels = (codes: (string | null)[]) =>
    codes.map((c) => (c === null ? undefined : CODE_LABELS[c])).filter((v) => v !== undefined);

  const region = [SIDO_NAMES[profile.region_sido ?? ""], profile.region_sigungu]
    .filter((v): v is string => Boolean(v))
    .join(" ");

  return [
    { label: "생년", values: profile.birth_year ? [`${profile.birth_year}년생`] : [] },
    { label: "사는 곳", values: region ? [region] : [] },
    { label: "성별", values: labels([profile.gender]) },
    { label: "소득", values: labels([profile.income_bracket]) },
    { label: "개인상황", values: labels(profile.situations) },
    { label: "가구상황", values: labels(profile.household) },
    { label: "사업자", values: labels([profile.business_status]) },
  ].filter((c) => c.values.length > 0);
}

function EmptyState({ title, body }: { title: string; body: string }) {
  return (
    <div className="py-8">
      <p className="text-sub">{title}</p>
      <p className="text-small text-muted mt-1">{body}</p>
    </div>
  );
}
