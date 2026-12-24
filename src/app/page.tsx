import Image from "next/image";
import Link from "next/link";
import { redirect } from "next/navigation";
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
import { sessionUser } from "@/lib/supabase/session";
import { lastFullSync } from "@/lib/sync/last-full";
import type { Profile } from "@/lib/verdict/gate";
import { buildProfileText } from "@/lib/verdict/prompt";
import { SIGNATURE_COLUMNS, profileSignature } from "@/lib/verdict/signature";
import type { DecidedVerdict } from "@/lib/verdict/validate";

export const dynamic = "force-dynamic";

type Search = Record<string, string | string[] | undefined>;

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? null;

export default async function Home({ searchParams }: { searchParams: Promise<Search> }) {
  const sp = await searchParams;
  const supabase = await createClient();

  const user = await sessionUser(supabase);
  const isMember = user !== null && !user.isAnonymous;

  const { data: profileRow } = isMember
    ? await supabase
        .from("profiles")
        .select(`${SIGNATURE_COLUMNS}, interests, nickname`)
        .eq("id", user.id)
        .maybeSingle()
    : { data: null };

  const row = profileRow as unknown as { interests: string[]; nickname: string | null } | null;
  const saved = row ? normalizeProfile(row) : null;
  // Signing up saves a row with only a nickname: that is not a condition yet.
  const profile = saved !== null && buildProfileText(saved) !== "" ? saved : null;

  const scrapsOnly = one(sp.scrap) === "1";
  const { data: scrapRows } = scrapsOnly && user
    ? await supabase.from("scraps").select("policy_id").eq("user_id", user.id)
    : { data: null };

  const q = one(sp.q)?.trim() || null;
  const showAll = q !== null && one(sp.all) === "1";
  const chosen = parseCategories(one(sp.cat));

  const filters: ListFilters = {
    ...defaultFilters(),
    scrapPolicyIds: scrapsOnly ? (scrapRows ?? []).map((r) => r.policy_id as string) : null,
    // Scraps and "show all" drop every condition: the visitor asked for exactly those policies.
    conditions:
      scrapsOnly || showAll
        ? null
        : {
            birthYear: profile?.birth_year ?? null,
            regionSido: profile?.region_sido ?? null,
            regionSigungu: profile?.region_sigungu ?? null,
          },
    // Default categories are for browsing. Under a search they would hide matches without a word.
    categories:
      chosen ??
      (scrapsOnly || q !== null
        ? null
        : (parseCategories(row?.interests.join(",") ?? null) ?? DEFAULT_CATEGORIES)),
    q,
    page: Math.max(1, Number.parseInt(one(sp.page) ?? "1", 10) || 1),
  };

  const signature = profile === null ? null : profileSignature(profile);

  const { rows, filteredCount, totalCount, error } = await fetchPolicies(supabase, filters);
  if (!error && rows.length === 0 && filters.page > 1) redirect(listHref(sp, { page: null }));

  const hidden = q !== null && !scrapsOnly ? totalCount - filteredCount : 0;
  const [verdicts, syncedAt] = await Promise.all([
    fetchVerdicts(signature, rows.map((r) => r.id)),
    lastFullSync(supabase),
  ]);

  const lastPage = Math.max(1, Math.ceil(filteredCount / PAGE_SIZE));

  return (
    <>
      <header className="bg-bg/85 border-divider sticky top-0 z-10 border-b backdrop-blur-sm">
        <div className="mx-auto flex w-full max-w-page items-center justify-between gap-3 px-4 py-2">
          <span className="flex shrink-0 items-center gap-2">
            <Image src="/logo.svg" alt="" width={28} height={28} priority />
            {/* Small phones have no room for both this and the name. */}
            <span className={`text-section ${row?.nickname ? "max-[379px]:sr-only" : ""}`}>오늘공고</span>
          </span>
          <div className="flex min-w-0 items-center gap-3">
            {row?.nickname ? (
              <span className="text-compact flex min-w-0">
                <strong className="truncate">{row.nickname}</strong>님
              </span>
            ) : null}
            <Link
              href={isMember ? "/profile" : "/login?redirect=/profile"}
              className={`btn shrink-0 ${profile ? "btn-secondary" : "btn-primary"}`}
            >
              {!isMember ? "로그인" : profile ? "내 조건 수정" : "내 조건 입력하기"}
            </Link>
          </div>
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
            {scrapsOnly ? "스크랩" : showAll ? "검색 결과" : "1차 조건 통과"}{" "}
            <strong>{filteredCount.toLocaleString()}</strong>건
            {scrapsOnly || showAll ? null : ` / 전체 ${totalCount.toLocaleString()}건`}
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
          <ConditionDetails conditions={profile && profileConditions(profile)} isMember={isMember} />
        </section>

        {hidden > 0 ? (
          <p className="text-small text-muted mt-5">
            신청 대상·분야·내 조건에 맞지 않는 공고 {hidden.toLocaleString()}건은 빠져 있습니다.{" "}
            <Link
              href={listHref(sp, { all: "1", cat: null, page: null })}
              className="text-accent-ink underline"
            >
              모두 보기
            </Link>
          </p>
        ) : showAll && !scrapsOnly ? (
          <p className="text-small text-muted mt-5">
            내 조건과 상관없이 모두 보고 있습니다.{" "}
            <Link href={listHref(sp, { all: null, page: null })} className="text-accent-ink underline">
              조건에 맞는 것만 보기
            </Link>
          </p>
        ) : null}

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
              isMember={isMember}
            />
          ) : filters.scrapPolicyIds?.length === 0 ? (
            <EmptyState
              title="스크랩한 정책이 없습니다"
              body="정책 상세 화면에서 ☆ 스크랩을 누르면 여기에 모입니다."
            />
          ) : q ? (
            <EmptyState
              title={hidden > 0 ? "조건에 맞는 검색 결과가 없습니다" : "검색 결과가 없습니다"}
              body="검색어를 지우거나 다른 말로 바꿔 보세요."
            />
          ) : totalCount === 0 ? (
            <EmptyState
              title="아직 수집된 정책이 없습니다"
              body="정책은 20분마다 자동으로 받아옵니다. 잠시 후 새로고침해 주세요."
            />
          ) : (
            <EmptyState
              title="이 조건에 맞는 정책이 없습니다"
              body="분야를 더 켜면 걸러진 정책도 볼 수 있습니다."
            />
          )}
        </section>

        {lastPage > 1 && rows.length > 0 ? <Pager page={filters.page} lastPage={lastPage} /> : null}

        <Footer syncedAt={latestOf(syncedAt)} />
      </main>
    </>
  );
}

function Footer({ syncedAt }: { syncedAt: string | null }) {
  return (
    <footer className="text-micro text-muted mt-8 flex flex-wrap gap-x-4 gap-y-1">
      {syncedAt ? <span>마지막 공고 갱신시간 — {syncedAt}</span> : null}
      <Link href="/privacy" className="underline">
        개인정보 처리방침
      </Link>
    </footer>
  );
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

// null when nothing valid was chosen.
function parseCategories(raw: string | null): Category[] | null {
  if (raw === "none") return [];
  const named = raw?.split(",") ?? [];
  const valid = CATEGORIES.filter((c) => named.includes(c));
  return valid.length > 0 ? valid : null;
}

function listHref(sp: Search, changes: Record<string, string | null>): string {
  const next = new URLSearchParams();
  for (const key of ["q", "cat", "scrap", "view", "all", "page"]) {
    const value = key in changes ? changes[key] : one(sp[key]);
    if (value) next.set(key, value);
  }
  return next.size > 0 ? `/?${next}` : "/";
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

function ConditionDetails({
  conditions,
  isMember,
}: {
  conditions: Condition[] | null;
  isMember: boolean;
}) {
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
            아직 없습니다. 오른쪽 위{" "}
            <strong className="text-[var(--ink)]">{isMember ? "내 조건 입력하기" : "로그인"}</strong>
            {isMember ? "로" : " 후"} 생년과 사는 곳만 넣어도 목록이 좁혀집니다.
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
