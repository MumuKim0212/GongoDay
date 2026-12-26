import Link from "next/link";

import { PAGE_SIZE } from "@/lib/policies/query";

import { Icon } from "./icons";

export function Pager({ page, total, href }: { page: number; total: number; href: (page: number) => string }) {
  const left = total - page * PAGE_SIZE;

  return (
    <nav
      aria-label="페이지"
      className="mt-6 flex flex-wrap items-center justify-center gap-x-6 gap-y-4 tabular-nums md:mt-8"
    >
      {page > 1 ? (
        <Link href={href(page - 1)} className="btn btn-secondary btn-lg pl-5 pr-7">
          <Icon name="back" weight={2.4} />
          이전 {PAGE_SIZE}건
        </Link>
      ) : null}
      <span className="text-muted">
        <strong className="text-ink">{page}</strong> / {Math.ceil(total / PAGE_SIZE)}
      </span>
      {left > 0 ? (
        <Link href={href(page + 1)} className="btn btn-primary btn-lg pl-7 pr-5">
          다음 {Math.min(left, PAGE_SIZE)}건
          <Icon name="next" weight={2.4} />
        </Link>
      ) : null}
    </nav>
  );
}
