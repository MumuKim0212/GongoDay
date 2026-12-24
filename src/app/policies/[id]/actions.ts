"use server";

import { revalidatePath } from "next/cache";
import { isAuthSessionMissingError } from "@supabase/supabase-js";

import { log } from "@/lib/log";
import { createClient } from "@/lib/supabase/server";

// Returns the message to show, or null when the scrap was saved.
export async function toggleScrap(_prev: string | null, formData: FormData): Promise<string | null> {
  const policyId = String(formData.get("policy_id") ?? "");
  const scrapped = formData.get("scrapped") === "1";

  const supabase = await createClient();
  let { data, error } = await supabase.auth.getUser();

  // The first scrap is what creates an anonymous user. Only a missing session counts: after any other
  // error this may be a member, and a new sign-in would replace their session.
  if (isAuthSessionMissingError(error)) ({ data, error } = await supabase.auth.signInAnonymously());

  const user = data.user;
  if (!user) {
    log.warn("scrap.no_session", { message: error?.message });
    return "지금은 스크랩할 수 없습니다. 잠시 후 다시 시도해 주세요.";
  }

  const result = scrapped
    ? await supabase.from("scraps").delete().eq("user_id", user.id).eq("policy_id", policyId)
    : await supabase
        .from("scraps")
        .upsert({ user_id: user.id, policy_id: policyId }, { onConflict: "user_id,policy_id" });

  if (result.error) {
    log.error("scrap.write_failed", { scrapped, message: result.error.message });
    return "스크랩을 저장하지 못했습니다. 잠시 후 다시 시도해 주세요.";
  }

  revalidatePath(`/policies/${policyId}`);
  revalidatePath("/");
  return null;
}
