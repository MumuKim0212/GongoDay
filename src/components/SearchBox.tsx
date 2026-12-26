"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { flushSync } from "react-dom";

import { Icon } from "./icons";

// Small screens show only the magnifier until it is pressed.
export function SearchBox({ q }: { q: string | null }) {
  const router = useRouter();
  const params = useSearchParams();
  const [pending, startTransition] = useTransition();
  const [open, setOpen] = useState(q !== null);
  const input = useRef<HTMLInputElement>(null);

  function search(e: React.FormEvent) {
    e.preventDefault();
    const text = input.current?.value.trim();
    const next = new URLSearchParams(params.toString());
    if (text) next.set("q", text);
    else next.delete("q");
    next.delete("all");
    next.delete("page");
    startTransition(() => router.push(next.size > 0 ? `/?${next}` : "/"));
  }

  return (
    <>
      <button
        type="button"
        aria-expanded={open}
        aria-controls="search"
        onClick={() => {
          flushSync(() => setOpen(!open));
          input.current?.focus();
        }}
        className="order-1 grid size-11 shrink-0 cursor-pointer place-items-center md:hidden"
      >
        <Icon name="search" size={23} weight={2} />
        <span className="sr-only">검색</span>
      </button>

      <form
        id="search"
        role="search"
        action="/"
        onSubmit={search}
        className={`bg-band-control text-band-muted has-[input:focus-visible]:outline-pencil h-12 min-w-0 items-center rounded-md has-[input:focus-visible]:outline-3 has-[input:focus-visible]:outline-offset-3 max-md:order-2 max-md:mr-3 max-md:mb-2 max-md:w-full md:flex md:w-80 ${open ? "flex" : "hidden"} ${pending ? "opacity-60" : ""}`}
      >
        <button type="submit" aria-label="찾기" className="grid h-full w-11 shrink-0 cursor-pointer place-items-center">
          <Icon name="search" />
        </button>
        <input
          ref={input}
          type="search"
          name="q"
          defaultValue={q ?? ""}
          enterKeyHint="search"
          placeholder="공고 이름으로 찾기"
          aria-label="공고 이름으로 찾기"
          className="placeholder:text-band-muted h-full min-w-0 flex-1 bg-transparent pr-4 text-white outline-none placeholder:opacity-100"
        />
      </form>
    </>
  );
}
