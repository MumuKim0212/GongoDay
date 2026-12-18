import type { SupabaseClient } from "@supabase/supabase-js";

import { log } from "@/lib/log";

const DEFAULT_PER_USER = 100;

const DEFAULT_GLOBAL = 2000;

function limitFrom(value: string | undefined, fallback: number): number {
  const n = Number.parseInt(value ?? "", 10);
  return Number.isInteger(n) && n >= 0 ? n : fallback;
}

export async function reserveAiCalls(
  db: SupabaseClient,
  userId: string | null,
  want: number,
): Promise<number | null> {
  if (want <= 0) return 0;

  const { data, error } = await db.rpc("reserve_ai_calls", {
    p_user: userId,
    p_want: want,
    p_user_limit: limitFrom(process.env.AI_DAILY_LIMIT_PER_USER, DEFAULT_PER_USER),
    p_global_limit: limitFrom(process.env.AI_DAILY_LIMIT_GLOBAL, DEFAULT_GLOBAL),
  });

  if (error || typeof data !== "number") {
    log.error("quota.reserve_failed", { message: error?.message ?? "bad_response" });
    return null;
  }
  return data;
}
