import Link from "next/link";
import { Fragment } from "react";

import { introduce } from "@/lib/profile/introduce";
import type { Profile } from "@/lib/verdict/gate";

import { Icon } from "./icons";
import { HeroTarget } from "./marks";

const UNDERLINE =
  "whitespace-nowrap underline decoration-pencil decoration-[max(3px,0.073em)] underline-offset-[max(7px,0.21em)] [text-decoration-skip-ink:none]";

function Hero({ title, children }: { title: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="mx-auto max-w-page px-5 pt-2 pb-7 md:px-6 md:pt-8 md:pb-9">
      <h1 className="text-hero relative z-1 max-md:leading-[1.46]">{title}</h1>
      <div className="flex items-end justify-between gap-2 md:gap-5">
        {children}
        <HeroTarget className="-mt-2 h-auto w-[clamp(120px,42vw,235px)] min-w-0 md:mt-[clamp(-200px,-14vw,-24px)] md:w-[clamp(140px,30.6vw,392px)]" />
      </div>
    </div>
  );
}

export function ConditionBand({ profile }: { profile: Profile }) {
  const { region, who, particle, others } = introduce(profile);
  const condition = (word: string) => (
    <Link href="/profile" className={`py-1.5 ${UNDERLINE}`}>
      {word}
    </Link>
  );

  return (
    <Hero
      title={
        <>
          {region !== null ? (
            <>
              {condition(region)}에 사는 <br className="md:hidden" />
            </>
          ) : null}
          {who.length === 0 ? "내" : null}
          {who.map((word, i) => (
            <Fragment key={word}>
              {i > 0 ? " " : null}
              {condition(word)}
            </Fragment>
          ))}
          {particle}
          <br />
          지금 신청할 수 있는 공고
        </>
      }
    >
      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-4 py-3 md:pt-6 md:pb-11">
        {others.length > 0 ? (
          <p className="text-lead text-band-muted">
            {others.map((name, i) => (
              <Fragment key={name}>
                {i > 0 ? ", " : null}
                <span className="whitespace-nowrap">{name}</span>
              </Fragment>
            ))}
            도 반영<span className="max-md:hidden">했습니다.</span>
          </p>
        ) : null}
        <Link href="/profile" className="link whitespace-nowrap md:text-[17px]">
          <Icon name="edit" size={18} weight={2} />
          조건 고치기
        </Link>
      </div>
    </Hero>
  );
}

export function WelcomeBand({ isMember, totalCount }: { isMember: boolean; totalCount: number }) {
  return (
    <Hero
      title={
        <>
          <span className={UNDERLINE}>사는 곳</span>과 <span className={UNDERLINE}>태어난 해</span>만 넣으면
          <span className="block text-balance">신청할 수 있는 공고를 골라 드립니다</span>
        </>
      }
    >
      <div className="w-min min-w-44 shrink-0 py-3 md:w-auto md:pt-6 md:pb-11">
        <p className="text-lead text-band-muted">
          온통청년과 정부24의 지원정책{totalCount > 0 ? ` ${totalCount.toLocaleString()}건` : ""}에서 찾습니다.
        </p>
        <Link
          href={isMember ? "/profile" : "/login?redirect=/profile"}
          className="btn btn-pencil btn-lg mt-3 md:mt-5"
        >
          {isMember ? "내 조건 입력하기" : "로그인하고 조건 넣기"}
          <span className="max-md:hidden">
            <Icon name="next" weight={2.4} />
          </span>
        </Link>
      </div>
    </Hero>
  );
}

// For a search and for scraps: these policies were asked for, so the title is not about the visitor.
export function ResultBand({
  title,
  backHref,
  children,
}: {
  title: string;
  backHref: string;
  children: React.ReactNode;
}) {
  return (
    <div className="mx-auto max-w-page px-5 pb-15 md:px-6 md:pt-2 md:pb-19">
      <Link href={backHref} className="link text-band-muted">
        <Icon name="back" weight={2.2} />
        공고 목록
      </Link>
      <h1 className="text-page mt-1 md:mt-3">{title}</h1>
      {children}
    </div>
  );
}
