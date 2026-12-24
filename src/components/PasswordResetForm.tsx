"use client";

import { useActionState } from "react";

import { requestPasswordReset, updatePassword, type PasswordState } from "@/app/login/actions";
import { submitWith } from "@/lib/form";

export function PasswordResetForm({ isMember }: { isMember: boolean }) {
  const [state, formAction, pending] = useActionState<PasswordState, FormData>(
    isMember ? updatePassword : requestPasswordReset,
    null,
  );

  return (
    <>
      {state?.ok ? null : (
        <form action={formAction} onSubmit={submitWith(formAction)} className="mt-5 flex flex-col gap-4">
          <label className="text-sub block">
            {isMember ? "새 비밀번호" : "가입한 이메일"}
            {isMember ? (
              <input
                type="password"
                name="password"
                required
                minLength={6}
                autoComplete="new-password"
                className="input mt-2 w-full"
                placeholder="6자 이상"
              />
            ) : (
              <input
                type="email"
                name="email"
                required
                autoComplete="email"
                className="input mt-2 w-full"
                placeholder="you@example.com"
              />
            )}
          </label>
          <button type="submit" disabled={pending} className="btn btn-primary btn-block">
            {pending ? "처리 중…" : isMember ? "비밀번호 바꾸기" : "재설정 메일 받기"}
          </button>
        </form>
      )}
      <p
        aria-live="polite"
        className={`text-small mt-3 ${state?.ok === false ? "text-danger" : "text-muted"}`}
      >
        {state?.message ?? ""}
      </p>
    </>
  );
}
