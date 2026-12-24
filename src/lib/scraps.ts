import type { SupabaseClient } from "@supabase/supabase-js";

import { log } from "@/lib/log";
import { createAdminClient } from "@/lib/supabase/admin";
import { sessionUser } from "@/lib/supabase/session";

// Runs a sign-in, then moves what the visitor scrapped before it into the account they signed in to.
export async function carryScraps<T>(supabase: SupabaseClient, signIn: () => Promise<T>): Promise<T> {
  const before = await sessionUser(supabase);
  const result = await signIn();
  const after = await sessionUser(supabase);
  if (before?.isAnonymous && after && !after.isAnonymous) await moveScraps(before.id, after.id);
  return result;
}

async function moveScraps(from: string, to: string): Promise<void> {
  const db = createAdminClient();
  const { data, error } = await db.from("scraps").select("policy_id, created_at").eq("user_id", from);
  if (error) return log.error("scrap.move_failed", { message: error.message });

  if (data.length > 0) {
    const { error: copyError } = await db.from("scraps").upsert(
      data.map((row) => ({ ...row, user_id: to })),
      { onConflict: "user_id,policy_id", ignoreDuplicates: true },
    );
    if (copyError) return log.error("scrap.move_failed", { message: copyError.message });
  }

  // The scraps were the only reason this anonymous user existed.
  const { error: deleteError } = await db.auth.admin.deleteUser(from);
  if (deleteError) log.warn("scrap.anonymous_delete_failed", { message: deleteError.message });
}
