"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useTransition } from "react";

import { CATEGORIES, CATEGORY_LABELS, type Category } from "@/lib/sources/category";

export function ListControls({
  categories,
  children,
}: {
  // null: no category filter, so every button is on.
  categories: Category[] | null;
  children: React.ReactNode;
}) {
  const router = useRouter();
  const params = useSearchParams();
  const [pending, startTransition] = useTransition();

  function toggleCategory(c: Category) {
    const on = new Set(categories ?? CATEGORIES);
    if (on.has(c)) on.delete(c);
    else on.add(c);

    const next = new URLSearchParams(params.toString());
    next.set("cat", on.size > 0 ? [...on].join(",") : "none");
    next.delete("page");
    startTransition(() => router.push(`/?${next}`));
  }

  return (
    <div
      role="group"
      aria-label="분야"
      className={`card flex items-center gap-1 p-2 transition-opacity max-md:overflow-x-auto max-md:[scrollbar-width:none] md:flex-wrap md:p-3 ${pending ? "opacity-60" : ""}`}
    >
      {CATEGORIES.filter((c) => c !== "etc").map((c) => {
        const on = categories === null || categories.includes(c);
        return (
          <button
            key={c}
            type="button"
            onClick={() => toggleCategory(c)}
            aria-pressed={on}
            className={`text-small min-h-11 shrink-0 cursor-pointer rounded-md px-4 whitespace-nowrap ${
              on ? "bg-ink text-surface font-bold" : "text-muted hover:bg-bg font-medium"
            }`}
          >
            {CATEGORY_LABELS[c]}
          </button>
        );
      })}
      {children}
    </div>
  );
}
