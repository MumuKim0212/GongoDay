"use server";

import { revalidatePath } from "next/cache";

import { log } from "@/lib/log";
import { createClient } from "@/lib/supabase/server";

export async function toggleScrap(formData: FormData): Promise<void> {
  const policyId = String(formData.get("policy_id") ?? "");
  const on = formData.get("scrapped") === "1";
  if (!policyId) return;

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) return;

  let result;
  if (on) {
    result = await supabase.from("scraps").delete().eq("user_id", user.id).eq("policy_id", policyId);
  } else {
    result = await supabase
      .from("scraps")
      .upsert({ user_id: user.id, policy_id: policyId }, { onConflict: "user_id,policy_id" });
  }

  if (result.error) log.error("scrap.write_failed", { scrapped: on, message: result.error.message });

  revalidatePath(`/policies/${policyId}`);

  revalidatePath("/");
}
