"use client";

import { useActionState } from "react";

import { deleteAccount, type SaveState } from "@/app/profile/actions";

export function DeleteAccount({ email }: { email: string | null }) {
  const [state, formAction, pending] = useActionState<SaveState, FormData>(deleteAccount, null);

  return (
    <details className="mt-6 px-2 md:mt-8 md:px-0">
      <summary className="text-small text-muted w-fit cursor-pointer py-3">계정 삭제</summary>
      <p className="text-small mt-1">
        <strong>{email}</strong> 계정과 저장한 조건, 스크랩, 텔레그램 연동을 모두 지웁니다. 되돌릴 수 없습니다.
      </p>
      <form action={formAction} className="mt-3 flex flex-wrap items-center gap-3">
        <button type="submit" disabled={pending} className="btn btn-secondary text-danger">
          {pending ? "삭제 중…" : "모두 지우고 탈퇴하기"}
        </button>
        <span aria-live="polite" className="text-small text-danger">
          {state?.message ?? ""}
        </span>
      </form>
    </details>
  );
}
