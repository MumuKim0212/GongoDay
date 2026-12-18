"use client";

import { useSearchParams } from "next/navigation";

import { parseView, type View } from "@/lib/policies/view";

export function ViewToggle() {
  const params = useSearchParams();
  const view = parseView(params.get("view"));

  const hrefFor = (v: View) => {
    const next = new URLSearchParams(params.toString());
    if (v === "list") next.set("view", "list");
    else next.delete("view");
    return next.toString() ? `/?${next}` : "/";
  };

  const swap = (e: React.MouseEvent<HTMLAnchorElement>, v: View) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    window.history.pushState(null, "", hrefFor(v));
  };

  const items = [
    { v: "tile" as const, label: "타일로 보기", icon: <TileIcon /> },
    { v: "list" as const, label: "목록으로 보기", icon: <ListIcon /> },
  ];

  return (
    <nav
      aria-label="보기 방식"
      className="border-divider flex items-center gap-1 rounded-pill border p-1"
    >
      {items.map((it) => {
        const on = view === it.v;
        return (
          <a
            key={it.v}
            href={hrefFor(it.v)}
            onClick={(e) => swap(e, it.v)}
            aria-label={it.label}
            title={it.label}
            aria-current={on ? "true" : undefined}
            className={`flex size-8 items-center justify-center rounded-pill transition-colors ${
              on
                ? "bg-[var(--accent-ink)] text-[var(--accent-on)]"
                : "text-muted hover:bg-[color-mix(in_srgb,var(--ink)_10%,transparent)]"
            }`}
          >
            {it.icon}
          </a>
        );
      })}
    </nav>
  );
}

function TileIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
      <rect x="1" y="1" width="6" height="6" rx="1.5" />
      <rect x="9" y="1" width="6" height="6" rx="1.5" />
      <rect x="1" y="9" width="6" height="6" rx="1.5" />
      <rect x="9" y="9" width="6" height="6" rx="1.5" />
    </svg>
  );
}

function ListIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
      <rect x="1" y="2" width="14" height="3.2" rx="1.5" />
      <rect x="1" y="6.9" width="14" height="3.2" rx="1.5" />
      <rect x="1" y="11.8" width="14" height="3.2" rx="1.5" />
    </svg>
  );
}
