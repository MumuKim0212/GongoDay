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
        if (!cameFromList()) return;
        e.preventDefault();
        router.back();
      }}
    >
      {children}
    </Link>
  );
}

// Going back keeps the page and the filters of the list. The header of a policy leads to other pages too,
// so the page before this one is not always the list.
function cameFromList(): boolean {
  const { navigation } = window as {
    navigation?: { currentEntry: NavigationHistoryEntry | null; entries(): NavigationHistoryEntry[] };
  };
  if (navigation?.currentEntry) {
    const previous = navigation.entries()[navigation.currentEntry.index - 1]?.url;
    return previous != null && new URL(previous).pathname === "/";
  }

  // A browser without the Navigation API only knows where the visit began.
  const [nav] = performance.getEntriesByType("navigation");
  if (!nav) return false;
  return new URL(nav.name).pathname !== window.location.pathname;
}
