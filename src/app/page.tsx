import Link from "next/link";
import { redirect } from "next/navigation";

import { ConditionBand, ResultBand, WelcomeBand } from "@/components/ListBand";
import { ListControls } from "@/components/ListControls";
import { CountMark, NoEntryMark, TargetMark } from "@/components/marks";
import { Pager } from "@/components/Pager";
import { PolicyList } from "@/components/PolicyList";
import { MainHeader } from "@/components/SiteHeader";
import { normalizeProfile } from "@/lib/profile/normalize";
import { CATEGORIES, DEFAULT_CATEGORIES, type Category } from "@/lib/sources/category";
import { PAGE_SIZE, defaultFilters, fetchPolicies, type ListFilters } from "@/lib/policies/query";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { sessionUser } from "@/lib/supabase/session";
import { lastFullSync } from "@/lib/sync/last-full";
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
  const { data: scrapRows } = user
    ? await supabase.from("scraps").select("policy_id").eq("user_id", user.id)
    : { data: null };
  const scrappedIds = (scrapRows ?? []).map((r) => r.policy_id as string);

  const q = one(sp.q)?.trim() || null;
  const showAll = q !== null && one(sp.all) === "1";
  const chosen = parseCategories(one(sp.cat));

  const filters: ListFilters = {
    ...defaultFilters(),
    scrapPolicyIds: scrapsOnly ? scrappedIds : null,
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

  return (
    <>
      <div className="band">
        <MainHeader viewer={{ isMember, nickname: row?.nickname ?? null }} q={q} scrapsOnly={scrapsOnly} />
        {scrapsOnly || q !== null ? (
          <ResultBand
            title={q === null ? "스크랩한 공고" : scrapsOnly ? `스크랩한 공고 중 ‘${q}’` : `‘${q}’ 검색 결과`}
            backHref={listHref(sp, { q: null, scrap: null, all: null, page: null })}
          >
            {hidden > 0 ? (
              <BandNote
                text={`신청 대상·분야·내 조건에 맞지 않는 공고 ${hidden.toLocaleString()}건은 빠져 있습니다.`}
                href={listHref(sp, { all: "1", cat: null, page: null })}
                action="모두 보기"
              />
            ) : showAll && !scrapsOnly ? (
              <BandNote
                text="내 조건과 상관없이 모두 보고 있습니다."
                href={listHref(sp, { all: null, page: null })}
                action="조건에 맞는 것만 보기"
              />
            ) : null}
          </ResultBand>
        ) : profile !== null ? (
          <ConditionBand profile={profile} />
        ) : (
          <WelcomeBand isMember={isMember} totalCount={totalCount} />
        )}
      </div>

      <main className="relative mx-auto -mt-7 w-full max-w-page px-3 pb-8 md:-mt-9 md:px-6 md:pb-14">
        <ListControls categories={filters.categories}>
          {error ? null : (
            <p id="count" className="text-small text-muted mr-3 ml-auto tabular-nums max-md:sr-only">
              {scrapsOnly || showAll ? null : `${totalCount.toLocaleString()}건 중 `}
              <strong className="text-ink">{filteredCount.toLocaleString()}건</strong>
            </p>
          )}
        </ListControls>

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
            scrappedIds={scrappedIds}
            title={<UnjudgedTitle isMember={isMember} browsing={q === null && !scrapsOnly} />}
          />
        ) : filters.scrapPolicyIds?.length === 0 ? (
          <EmptyState
            title="스크랩한 정책이 없습니다"
            body="공고 오른쪽 위의 책갈피를 누르면 여기에 모입니다."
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

        {filteredCount > PAGE_SIZE && rows.length > 0 ? (
          <Pager
            page={filters.page}
            total={filteredCount}
            href={(page) => listHref(sp, { page: page > 1 ? String(page) : null })}
          />
        ) : null}

        <Footer syncedAt={latestOf(syncedAt)} />
      </main>
    </>
  );
}

function BandNote({ text, href, action }: { text: string; href: string; action: string }) {
  return (
    <p className="text-lead text-band-muted mt-2 flex flex-wrap items-center gap-x-4">
      {text}
      <Link href={href} className="link text-white underline underline-offset-4">
        {action}
      </Link>
    </p>
  );
}

function UnjudgedTitle({ isMember, browsing }: { isMember: boolean; browsing: boolean }) {
  if (browsing) {
    return (
      <>
        <div className="text-body mb-8 flex flex-wrap items-center gap-x-8 gap-y-2 px-2 md:mb-11 md:px-0">
          <p className="text-muted max-lg:w-full">조건을 넣으면 공고마다 이렇게 알려 드립니다.</p>
          <p className="flex items-center gap-3 font-semibold">
            <TargetMark className="size-6" />
            바로 신청할 수 있습니다
          </p>
          <p className="flex items-center gap-3 font-semibold">
            <CountMark count={2} className="size-6" />
            이것만 확인하면 됩니다
          </p>
          <p className="flex items-center gap-3 font-semibold">
            <NoEntryMark className="size-6" />
            조건이 맞지 않습니다
          </p>
        </div>
        <h2 className="text-title mb-3 px-2 md:mb-4 md:px-0">새로 올라온 공고</h2>
      </>
    );
  }

  return (
    <div className="mb-3 px-2 md:mb-4 md:px-0">
      <h2 className="sr-only">공고</h2>
      <p className="text-body text-muted">
        <Link href={isMember ? "/profile" : "/login?redirect=/profile"} className="link">
          {isMember ? "내 조건 입력하기" : "로그인"}
        </Link>
        {isMember ? "로" : " 후"} 조건을 넣으면 이 목록을 판정할 수 있습니다.
      </p>
    </div>
  );
}

function Footer({ syncedAt }: { syncedAt: string | null }) {
  return (
    <footer className="text-micro text-faint mt-6 flex flex-wrap items-center justify-center gap-x-5 md:mt-8">
      {syncedAt ? <span>마지막 공고 갱신 {syncedAt}</span> : null}
      <Link href="/privacy" className="inline-flex min-h-11 items-center underline">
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
  for (const key of ["q", "cat", "scrap", "all", "page"]) {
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

function EmptyState({ title, body }: { title: string; body: string }) {
  return (
    <div className="card mt-7 px-6 py-14 text-center md:mt-9 md:py-20">
      <p className="text-item">{title}</p>
      <p className="text-body text-muted mt-2">{body}</p>
    </div>
  );
}
