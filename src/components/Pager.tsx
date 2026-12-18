"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";

export function Pager({ page, lastPage }: { page: number; lastPage: number }) {
  const params = useSearchParams();

  const href = (p: number) => {
    const next = new URLSearchParams(params.toString());
    next.delete("page");
    if (p > 1) next.set("page", String(p));
    return next.toString() ? `/?${next}` : "/";
  };

  return (
    <nav className="mt-6 flex items-center justify-between">
      {page > 1 ? (
        <Link href={href(page - 1)} className="btn btn-ghost">
          ← 이전
        </Link>
      ) : (
        <span />
      )}
      <span className="text-small text-muted tabular-nums">
        {page} / {lastPage}
      </span>
      {page < lastPage ? (
        <Link href={href(page + 1)} className="btn btn-ghost">
          다음 →
        </Link>
      ) : (
        <span />
      )}
    </nav>
  );
}
