"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import type { AuthError } from "@supabase/supabase-js";

import { log } from "@/lib/log";
import { carryScraps } from "@/lib/scraps";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { sessionUser } from "@/lib/supabase/session";

export type PasswordState = { ok: boolean; message: string; needsConfirmation?: boolean } | null;

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const PASSWORD_MIN = 6;

// Supabase answers in English. Codes: https://supabase.com/docs/guides/auth/debugging/error-codes
const AUTH_MESSAGES: Record<string, string> = {
  invalid_credentials: "이메일 또는 비밀번호가 올바르지 않습니다.",
  user_already_exists: "이미 가입된 이메일입니다. 로그인해 주세요.",
  weak_password: "쉽게 추측할 수 있는 비밀번호입니다. 더 길거나 복잡하게 입력해 주세요.",
  same_password: "지금 쓰는 것과 다른 비밀번호를 입력해 주세요.",
  email_address_invalid: "메일을 받을 수 없는 주소입니다. 다시 확인해 주세요.",
  email_address_not_authorized: "지금은 이 주소로 메일을 보낼 수 없습니다. 운영자에게 문의해 주세요.",
  over_email_send_rate_limit: "메일을 너무 자주 요청했습니다. 잠시 후 다시 시도해 주세요.",
  over_request_rate_limit: "시도가 너무 많습니다. 잠시 후 다시 시도해 주세요.",
};

function explain(action: string, error: AuthError): string {
  // The message can contain the email address, so only the code goes into the log.
  log.warn(`login.${action}_failed`, { code: error.code, status: error.status });
  return AUTH_MESSAGES[error.code ?? ""] ?? "지금은 처리할 수 없습니다. 잠시 후 다시 시도해 주세요.";
}

async function callbackUrl(next: string): Promise<string> {
  const h = await headers();
  const proto = h.get("x-forwarded-proto") ?? "http";
  const host = h.get("x-forwarded-host") ?? h.get("host");
  return `${proto}://${host}/auth/callback?next=${encodeURIComponent(next)}`;
}

export async function signUpWithEmailPassword(_prev: PasswordState, formData: FormData): Promise<PasswordState> {
  const email = String(formData.get("email") ?? "").trim();
  const password = String(formData.get("password") ?? "");
  const nickname = String(formData.get("nickname") ?? "").trim();

  if (nickname === "" || nickname.length > 20) {
    return { ok: false, message: "이름(닉네임)을 1~20자로 입력해 주세요." };
  }
  if (!EMAIL_RE.test(email)) {
    return { ok: false, message: "올바른 이메일 주소를 입력해 주세요." };
  }
  if (password.length < PASSWORD_MIN) {
    return { ok: false, message: `비밀번호는 ${PASSWORD_MIN}자 이상이어야 합니다.` };
  }
  if (formData.get("privacy_agreed") !== "on") {
    return { ok: false, message: "개인정보 수집·이용에 동의해야 가입할 수 있습니다." };
  }

  const redirectNext = String(formData.get("redirectTo") ?? "/profile");
  const supabase = await createClient();
  const { data, error } = await carryScraps(supabase, async () =>
    supabase.auth.signUp({ email, password, options: { emailRedirectTo: await callbackUrl(redirectNext) } }),
  );

  if (error) return { ok: false, message: explain("signup", error) };

  if (data.user && data.user.identities && data.user.identities.length === 0) {
    return { ok: false, message: AUTH_MESSAGES.user_already_exists };
  }

  if (data.user) {
    const { error: profileError } = await createAdminClient()
      .from("profiles")
      .upsert({ id: data.user.id, nickname, privacy_agreed_at: new Date().toISOString() });
    if (profileError) {
      log.error("login.nickname_save_failed", { message: profileError.message });
    }
  }

  if (!data.session) {
    return { ok: true, needsConfirmation: true, message: "확인 메일을 보냈습니다. 메일함을 확인해 주세요." };
  }

  return { ok: true, message: "" };
}

export async function signInWithEmailPassword(_prev: PasswordState, formData: FormData): Promise<PasswordState> {
  const email = String(formData.get("email") ?? "").trim();
  const password = String(formData.get("password") ?? "");

  if (!EMAIL_RE.test(email) || password === "") {
    return { ok: false, message: "이메일과 비밀번호를 확인해 주세요." };
  }

  const supabase = await createClient();
  const { error } = await carryScraps(supabase, () => supabase.auth.signInWithPassword({ email, password }));

  // Supabase checks the password first, so this tells nothing to someone who does not know it.
  if (error?.code === "email_not_confirmed") {
    const { error: resendError } = await supabase.auth.resend({
      type: "signup",
      email,
      options: { emailRedirectTo: await callbackUrl("/profile") },
    });
    if (resendError) explain("resend", resendError);
    return {
      ok: false,
      message: `이메일 확인이 필요합니다. ${resendError ? "먼저 받은" : "방금 다시 보낸"} 메일의 링크를 열어 주세요.`,
    };
  }
  if (error) return { ok: false, message: explain("signin", error) };

  return { ok: true, message: "" };
}

export async function requestPasswordReset(_prev: PasswordState, formData: FormData): Promise<PasswordState> {
  const email = String(formData.get("email") ?? "").trim();
  if (!EMAIL_RE.test(email)) {
    return { ok: false, message: "올바른 이메일 주소를 입력해 주세요." };
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: await callbackUrl("/reset-password"),
  });
  if (error) return { ok: false, message: explain("reset", error) };

  // Supabase answers the same for an unknown address, and so do we.
  return { ok: true, message: "가입된 주소라면 재설정 메일을 보냈습니다. 메일함을 확인해 주세요." };
}

export async function updatePassword(_prev: PasswordState, formData: FormData): Promise<PasswordState> {
  const password = String(formData.get("password") ?? "");
  if (password.length < PASSWORD_MIN) {
    return { ok: false, message: `비밀번호는 ${PASSWORD_MIN}자 이상이어야 합니다.` };
  }

  const supabase = await createClient();
  const user = await sessionUser(supabase);
  if (user === null || user.isAnonymous) redirect("/reset-password?error=link_expired");

  const { error } = await supabase.auth.updateUser({ password });
  if (error) return { ok: false, message: explain("password_update", error) };

  return { ok: true, message: "비밀번호를 바꿨습니다." };
}

// Our mail templates link to /auth/confirm?token_hash={{ .TokenHash }}&type=email (or recovery). Its button calls this.
export async function confirmEmail(formData: FormData): Promise<void> {
  const recovery = formData.get("type") === "recovery";
  const supabase = await createClient();
  const { error } = await carryScraps(supabase, () =>
    supabase.auth.verifyOtp({
      type: recovery ? "recovery" : "email",
      token_hash: String(formData.get("token_hash") ?? ""),
    }),
  );

  if (error) explain("confirm", error);
  const failed = error ? "?error=link_expired" : "";
  redirect(recovery ? `/reset-password${failed}` : error ? `/login${failed}` : "/profile");
}
