import Link from "next/link";

import { Icon } from "./icons";
import { LogoMark } from "./marks";
import { SearchBox } from "./SearchBox";

type Viewer = { isMember: boolean; nickname: string | null };

export function SiteHeader({ children }: { children?: React.ReactNode }) {
  return (
    <header className="mx-auto flex w-full max-w-page items-center gap-x-5 px-6 py-4 max-md:flex-wrap md:min-h-20 max-md:gap-x-0 max-md:py-2 max-md:pr-2 max-md:pl-5">
      <Link
        href="/"
        className="flex min-h-11 shrink-0 items-center gap-2 text-[20px] font-extrabold tracking-[-0.04em] md:mr-auto md:text-[22px]"
      >
        <LogoMark className="size-7 md:size-8" />
        오늘공고
      </Link>
      {children}
    </header>
  );
}

// The header of the list and of a policy.
export function MainHeader({
  viewer,
  q = null,
  scrapsOnly = false,
}: {
  viewer: Viewer;
  q?: string | null;
  scrapsOnly?: boolean;
}) {
  return (
    <SiteHeader>
      <SearchBox key={q ?? ""} q={q} />

      <Link
        href="/?scrap=1"
        aria-current={scrapsOnly ? "page" : undefined}
        className="flex min-h-11 shrink-0 items-center justify-center gap-2 px-2 font-semibold max-md:order-1 max-md:w-11 max-md:px-0 max-md:[&_svg]:size-[23px]"
      >
        <Icon name="bookmark" filled={scrapsOnly} />
        <span className="max-md:sr-only">스크랩</span>
      </Link>

      <Link
        href={viewer.isMember ? "/profile" : "/login?redirect=/profile"}
        className="md:bg-band-control flex min-h-11 min-w-0 items-center gap-3 font-bold whitespace-nowrap max-md:flex-1 max-md:justify-end max-md:px-2 md:min-h-12 md:rounded-md md:px-5"
      >
        {viewer.nickname ? (
          <span className="text-band-muted flex min-w-0 font-medium">
            <span className="truncate md:max-w-40">{viewer.nickname}</span>님
          </span>
        ) : null}
        <span className={viewer.nickname ? "max-md:sr-only" : ""}>{viewer.isMember ? "내 조건" : "로그인"}</span>
      </Link>
    </SiteHeader>
  );
}
