"use client";

import { useActionState } from "react";

import { toggleScrap } from "@/app/policies/[id]/actions";

import { Icon } from "./icons";

// title: the button is only an icon, so its name has to say which policy it is for.
export function ScrapButton({
  policyId,
  scrapped,
  title,
}: {
  policyId: string;
  scrapped: boolean;
  title?: string;
}) {
  const [error, formAction, pending] = useActionState(toggleScrap, null);
  const label = scrapped ? "스크랩 해제" : "스크랩";
  const icon = <Icon name="bookmark" size={title ? 22 : 20} filled={scrapped} />;

  return (
    <form action={formAction} className="flex flex-wrap items-center gap-x-3 gap-y-1">
      <input type="hidden" name="policy_id" value={policyId} />
      <input type="hidden" name="scrapped" value={scrapped ? "1" : "0"} />
      {title ? (
        <button
          type="submit"
          disabled={pending}
          aria-label={`${title} ${label}`}
          className={`grid size-11 cursor-pointer place-items-center disabled:opacity-55 ${scrapped ? "text-accent-ink" : "text-faint"}`}
        >
          {icon}
        </button>
      ) : (
        <button type="submit" disabled={pending} className="btn btn-band btn-xl">
          {icon}
          {label}
        </button>
      )}
      <span role="status" className={title ? "absolute top-full right-0" : "text-small font-semibold empty:-ml-3"}>
        {error && title ? (
          <span className="text-micro text-danger bg-surface border-divider-strong block w-max max-w-60 rounded-sm border px-3 py-2">
            {error}
          </span>
        ) : (
          error
        )}
      </span>
    </form>
  );
}
