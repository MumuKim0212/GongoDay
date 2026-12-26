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
    <div className="card max-w-120 p-5 md:p-8">
      {state?.ok ? null : (
        <form action={formAction} onSubmit={submitWith(formAction)} className="flex flex-col gap-5">
          <label className="text-sub block">
            {isMember ? "새 비밀번호" : "가입한 이메일"}
            {isMember ? (
              <input
                type="password"
                name="password"
                required
                minLength={6}
                autoComplete="new-password"
                className="input mt-2"
                placeholder="6자 이상"
              />
            ) : (
              <input
                type="email"
                name="email"
                required
                autoComplete="email"
                className="input mt-2"
                placeholder="you@example.com"
              />
            )}
          </label>
          <button type="submit" disabled={pending} className="btn btn-primary btn-lg w-full">
            {pending ? "처리 중…" : isMember ? "비밀번호 바꾸기" : "재설정 메일 받기"}
          </button>
        </form>
      )}
      <p
        aria-live="polite"
        className={state?.ok ? "" : "text-small text-danger mt-3 empty:mt-0"}
      >
        {state?.message ?? ""}
      </p>
    </div>
  );
}
