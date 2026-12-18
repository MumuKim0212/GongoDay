"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";

export function BackToList({
  className,
  children,
}: {
  className: string;
  children: React.ReactNode;
}) {
  const router = useRouter();

  return (
    <Link
      href="/"
      className={className}
      onClick={(e) => {
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        if (!enteredFromInside()) return;
        e.preventDefault();
        router.back();
      }}
    >
      {children}
    </Link>
  );
}

function enteredFromInside(): boolean {
  const [nav] = performance.getEntriesByType("navigation");
  if (!nav) return false;
  return new URL(nav.name).pathname !== window.location.pathname;
}
