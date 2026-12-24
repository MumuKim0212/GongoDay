"use client";

import { useActionState } from "react";

import { toggleScrap } from "@/app/policies/[id]/actions";

export function ScrapButton({ policyId, scrapped }: { policyId: string; scrapped: boolean }) {
  const [error, formAction, pending] = useActionState(toggleScrap, null);

  return (
    <form action={formAction} className="flex flex-wrap items-center gap-2">
      <input type="hidden" name="policy_id" value={policyId} />
      <input type="hidden" name="scrapped" value={scrapped ? "1" : "0"} />
      <button type="submit" disabled={pending} className={scrapped ? "btn btn-ghost" : "btn btn-secondary"}>
        {scrapped ? "★ 스크랩 해제" : "☆ 스크랩"}
      </button>
      <span role="status" className="text-micro text-danger">
        {error}
      </span>
    </form>
  );
}
