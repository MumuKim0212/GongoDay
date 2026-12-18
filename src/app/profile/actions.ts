"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import {
  BIRTH_YEAR_MIN,
  BUSINESS_STATUSES,
  GENDERS,
  HOUSEHOLDS,
  INCOME_BRACKETS,
  SIDO_OPTIONS,
  SIGUNGU_OPTIONS,
  SITUATIONS,
  type Option,
} from "@/lib/profile/schema";
import { log } from "@/lib/log";
import { CATEGORIES } from "@/lib/sources/category";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { buildDeepLink, createLinkToken } from "@/lib/telegram/link";

export type SaveState = { ok: boolean; message: string } | null;

export async function saveProfile(_prev: SaveState, formData: FormData): Promise<SaveState> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { ok: false, message: "세션이 없어 저장하지 못했습니다. 새로고침한 뒤 다시 시도해 주세요." };
  }

  if (user.is_anonymous) {
    return { ok: false, message: "로그인이 필요합니다. 새로고침한 뒤 로그인해 주세요." };
  }

  const thisYear = new Date().getFullYear();
  const birthText = text(formData, "birth_year");
  let birthYear: number | null = null;
  if (birthText !== "") {
    const n = Number.parseInt(birthText, 10);
    if (!/^\d{4}$/.test(birthText) || n < BIRTH_YEAR_MIN || n > thisYear) {
      return {
        ok: false,
        message: `출생년도는 ${BIRTH_YEAR_MIN}~${thisYear} 사이 네 자리로 입력해 주세요.`,
      };
    }
    birthYear = n;
  }

  const regionSido = one(formData, "region_sido", codes(SIDO_OPTIONS));

  const sigunguText = text(formData, "region_sigungu");
  const regionSigungu =
    regionSido !== null && SIGUNGU_OPTIONS[regionSido].includes(sigunguText) ? sigunguText : null;

  const { error } = await createAdminClient().from("profiles").upsert({
    id: user.id,
    birth_year: birthYear,
    gender: one(formData, "gender", codes(GENDERS)),
    region_sido: regionSido,
    region_sigungu: regionSigungu,
    income_bracket: one(formData, "income_bracket", codes(INCOME_BRACKETS)),
    situations: many(formData, "situations", codes(SITUATIONS)),
    household: many(formData, "household", codes(HOUSEHOLDS)),
    business_status: one(formData, "business_status", codes(BUSINESS_STATUSES)),
    interests: many(formData, "interests", CATEGORIES),
    updated_at: new Date().toISOString(),
  });

  if (error) {
    log.error("profile.save_failed", { message: error.message });
    return { ok: false, message: `저장하지 못했습니다: ${error.message}` };
  }

  revalidatePath("/", "layout");

  redirect("/");
}

export async function signOut(): Promise<void> {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/");
}

export async function startTelegramLink(): Promise<{ url: string } | { redirect: string }> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user || user.is_anonymous) {
    return { redirect: "/login?redirect=/profile" };
  }

  const result = await createLinkToken(user.id);
  if ("error" in result) {
    log.error("telegram.link_token_failed", { message: result.error });
    return { redirect: "/profile" };
  }

  return { url: buildDeepLink(result.token) };
}

export async function unlinkTelegram(): Promise<SaveState> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user || user.is_anonymous) redirect("/profile");

  const { error } = await createAdminClient()
    .from("profiles")
    .update({ telegram_chat_id: null, telegram_notify_min_score: null })
    .eq("id", user.id);
  if (error) {
    log.error("telegram.unlink_failed", { message: error.message });
    return { ok: false, message: `연동 해제에 실패했습니다: ${error.message}` };
  }

  revalidatePath("/profile");
  return { ok: true, message: "연동을 해제했습니다." };
}

export async function setNotifyMinScore(_prev: SaveState, formData: FormData): Promise<SaveState> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user || user.is_anonymous) redirect("/profile");

  const raw = formData.get("min_score");
  const n = typeof raw === "string" ? Number.parseInt(raw, 10) : NaN;
  const minScore = Number.isInteger(n) && n >= 1 && n <= 5 ? n : null;

  const { error } = await createAdminClient()
    .from("profiles")
    .update({ telegram_notify_min_score: minScore })
    .eq("id", user.id);
  if (error) {
    log.error("telegram.set_min_score_failed", { message: error.message });
    return { ok: false, message: `저장하지 못했습니다: ${error.message}` };
  }

  revalidatePath("/profile");
  return { ok: true, message: "저장했습니다." };
}

const codes = (options: Option[]) => options.map((o) => o.code);

function text(formData: FormData, name: string): string {
  const v = formData.get(name);
  return typeof v === "string" ? v.trim() : "";
}

function one(formData: FormData, name: string, allowed: readonly string[]): string | null {
  const v = text(formData, name);
  return allowed.includes(v) ? v : null;
}

function many(formData: FormData, name: string, allowed: readonly string[]): string[] {
  return formData
    .getAll(name)
    .filter((v): v is string => typeof v === "string" && allowed.includes(v));
}
