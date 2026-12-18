"use server";

import { headers } from "next/headers";

import { log } from "@/lib/log";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

export type PasswordState = { ok: boolean; message: string; needsConfirmation?: boolean } | null;

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

async function origin(): Promise<string> {
  const h = await headers();
  const proto = h.get("x-forwarded-proto") ?? "http";
  const host = h.get("x-forwarded-host") ?? h.get("host");
  return `${proto}://${host}`;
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
  if (password.length < 6) {
    return { ok: false, message: "비밀번호는 6자 이상이어야 합니다." };
  }

  const redirectNext = String(formData.get("redirectTo") ?? "/profile");
  const supabase = await createClient();
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: { emailRedirectTo: `${await origin()}/auth/callback?next=${encodeURIComponent(redirectNext)}` },
  });

  if (error) {
    return { ok: false, message: `가입하지 못했습니다: ${error.message}` };
  }

  if (data.user && data.user.identities && data.user.identities.length === 0) {
    return { ok: false, message: "이미 가입된 이메일입니다. 로그인해 주세요." };
  }

  if (data.user) {
    const { error: profileError } = await createAdminClient()
      .from("profiles")
      .upsert({ id: data.user.id, nickname });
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
  const { error } = await supabase.auth.signInWithPassword({ email, password });

  if (error) {
    return { ok: false, message: "이메일 또는 비밀번호가 올바르지 않습니다." };
  }

  return { ok: true, message: "" };
}
