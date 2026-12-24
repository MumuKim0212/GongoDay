"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useState, useTransition } from "react";

import { CATEGORIES, CATEGORY_LABELS, type Category } from "@/lib/sources/category";

export function ListControls({
  categories,
  q,
  scrapsOnly,
}: {
  // null: no category filter, so every button is on.
  categories: Category[] | null;
  q: string | null;
  scrapsOnly: boolean;
}) {
  const router = useRouter();
  const params = useSearchParams();
  const [pending, startTransition] = useTransition();
  const [text, setText] = useState(q ?? "");

  function push(mutate: (p: URLSearchParams) => void) {
    const next = new URLSearchParams(params.toString());
    mutate(next);
    next.delete("page");
    startTransition(() => router.push(next.toString() ? `/?${next}` : "/"));
  }

  function toggleCategory(c: Category) {
    const on = new Set(categories ?? CATEGORIES);
    if (on.has(c)) on.delete(c);
    else on.add(c);
    push((p) => (on.size > 0 ? p.set("cat", [...on].join(",")) : p.set("cat", "none")));
  }

  return (
    <div className={pending ? "opacity-60 transition-opacity" : "transition-opacity"}>
      <div className="flex flex-wrap gap-1.5">
        {CATEGORIES.filter((c) => c !== "etc").map((c) => {
          const on = categories === null || categories.includes(c);
          return (
            <button
              key={c}
              type="button"
              onClick={() => toggleCategory(c)}
              aria-pressed={on}
              className={`tag tag-btn transition-colors ${on ? "tag-solid" : "tag-outline"}`}
            >
              {on ? "✓ " : ""}
              {CATEGORY_LABELS[c]}
            </button>
          );
        })}
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            push((p) => {
              if (text.trim()) p.set("q", text.trim());
              else p.delete("q");
              p.delete("all");
            });
          }}
          className="flex items-stretch gap-1"
        >
          <input
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="정책명 검색"
            aria-label="정책명 검색"
            className="input w-36"
          />
          <button type="submit" className="btn btn-secondary">
            검색
          </button>
        </form>

        <label className="text-compact text-muted flex items-center gap-1.5">
          <input
            type="checkbox"
            checked={scrapsOnly}
            onChange={(e) => push((p) => (e.target.checked ? p.set("scrap", "1") : p.delete("scrap")))}
          />
          스크랩만 보기
        </label>
      </div>
    </div>
  );
}
