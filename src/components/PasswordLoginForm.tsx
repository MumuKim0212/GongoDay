"use client";

import Link from "next/link";
import { useActionState, useEffect, useState } from "react";

import {
  signInWithEmailPassword,
  signUpWithEmailPassword,
  type PasswordState,
} from "@/app/login/actions";
import { submitWith } from "@/lib/form";

function EyeIcon() {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7-10-7-10-7Z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  );
}

function EyeOffIcon() {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M3 3l18 18" />
      <path d="M10.6 5.2A10.4 10.4 0 0 1 12 5c6.4 0 10 7 10 7a17.6 17.6 0 0 1-3.4 4.3M6.5 6.6C3.9 8.3 2 12 2 12s3.6 7 10 7c1.3 0 2.5-.2 3.6-.6" />
      <path d="M9.9 9.9a3 3 0 0 0 4.2 4.2" />
    </svg>
  );
}

export function PasswordLoginForm({ redirectTo }: { redirectTo: string }) {
  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [showPassword, setShowPassword] = useState(false);
  const [signInState, signInAction, signingIn] = useActionState<PasswordState, FormData>(
    signInWithEmailPassword,
    null,
  );
  const [signUpState, signUpAction, signingUp] = useActionState<PasswordState, FormData>(
    signUpWithEmailPassword,
    null,
  );

  const formAction = mode === "signin" ? signInAction : signUpAction;
  const activeState = mode === "signin" ? signInState : signUpState;
  const pending = mode === "signin" ? signingIn : signingUp;
  const loggedIn = activeState?.ok === true && !activeState.needsConfirmation;
  const needsConfirmation = signUpState?.ok === true && signUpState.needsConfirmation === true;

  // A full load that replaces this page: otherwise "back to the list" would return to the login form.
  useEffect(() => {
    if (loggedIn) window.location.replace(redirectTo);
  }, [loggedIn, redirectTo]);

  if (loggedIn) {
    return <p className="card max-w-120 p-5 md:p-8">로그인되었습니다. 이동하는 중…</p>;
  }

  if (needsConfirmation && signUpState) {
    return <p className="card max-w-120 p-5 md:p-8">{signUpState.message}</p>;
  }

  return (
    <div className="card max-w-120 p-5 md:p-8">
      <h2 className="text-title">{mode === "signin" ? "로그인" : "회원가입"}</h2>

      <form action={formAction} onSubmit={submitWith(formAction)} className="mt-5 flex flex-col gap-4">
        <input type="hidden" name="redirectTo" value={redirectTo} />

        {mode === "signup" ? (
          <label className="text-sub block">
            이름(닉네임)
            <input
              type="text"
              name="nickname"
              required
              maxLength={20}
              className="input mt-2"
              placeholder="화면에 보일 이름"
            />
          </label>
        ) : null}

        <label className="text-sub block">
          이메일
          <input
            type="email"
            name="email"
            required
            autoComplete="email"
            className="input mt-2"
            placeholder="you@example.com"
          />
        </label>

        <label className="text-sub block">
          비밀번호
          <div className="relative mt-2">
            <input
              type={showPassword ? "text" : "password"}
              name="password"
              required
              minLength={6}
              autoComplete={mode === "signin" ? "current-password" : "new-password"}
              className="input pr-13"
              placeholder="6자 이상"
            />
            <button
              type="button"
              onClick={() => setShowPassword((v) => !v)}
              aria-pressed={showPassword}
              aria-label={showPassword ? "비밀번호 숨기기" : "비밀번호 표시"}
              className="text-faint hover:text-ink absolute top-1/2 right-0.5 flex size-11 -translate-y-1/2 cursor-pointer items-center justify-center rounded-md"
            >
              {showPassword ? <EyeOffIcon /> : <EyeIcon />}
            </button>
          </div>
        </label>

        {mode === "signup" ? (
          <div>
            <label className="text-small flex min-h-11 items-center gap-3 font-semibold">
              <input type="checkbox" name="privacy_agreed" required className="size-5 shrink-0" />
              <span>(필수) 만 14세 이상이며, 개인정보 수집·이용에 동의합니다.</span>
            </label>
            <p className="text-micro text-muted mt-1">
              이메일·비밀번호·닉네임을 회원 식별, 로그인, 이름 표시에 쓰고 탈퇴하면 지웁니다. 동의하지 않으면
              가입할 수 없지만, 공고는 가입 없이도 볼 수 있습니다.{" "}
              <Link href="/privacy" target="_blank" className="text-link">
                개인정보 처리방침
              </Link>
            </p>
          </div>
        ) : null}

        <div>
          <button type="submit" disabled={pending} className="btn btn-primary btn-lg w-full">
            {pending ? "처리 중…" : mode === "signin" ? "로그인" : "가입하기"}
          </button>

          <p
            aria-live="polite"
            className={`text-small mt-3 empty:mt-0 ${activeState?.ok === false ? "text-danger" : "text-muted"}`}
          >
            {activeState ? activeState.message : ""}
          </p>
        </div>
      </form>

      <div className="border-divider text-small text-muted mt-6 flex flex-wrap items-center gap-x-3 border-t pt-4">
        <span>{mode === "signin" ? "계정이 없으신가요?" : "이미 계정이 있으신가요?"}</span>
        <button
          type="button"
          onClick={() => setMode((m) => (m === "signin" ? "signup" : "signin"))}
          className="link"
        >
          {mode === "signin" ? "가입하기" : "로그인"}
        </button>
      </div>
      {mode === "signin" ? (
        <Link href="/reset-password" className="link">
          비밀번호를 잊으셨나요?
        </Link>
      ) : null}
    </div>
  );
}
