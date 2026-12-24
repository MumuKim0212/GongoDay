import type { SupabaseClient } from "@supabase/supabase-js";

import { alertAdmin } from "@/lib/alert";
import { log } from "@/lib/log";

const DEFAULT_PER_USER = 100;

const DEFAULT_GLOBAL = 2000;

const CALLS_BEFORE_ALERT = 3;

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

// An OpenAI outage must not use up the day's allowance.
export async function refundAiCalls(db: SupabaseClient, userId: string | null, count: number): Promise<void> {
  if (count <= 0) return;
  const { error } = await db.rpc("refund_ai_calls", { p_user: userId, p_count: count });
  if (error) log.error("quota.refund_failed", { count, message: error.message });
}

// Every call of a batch failing usually means a billing or key problem, which only the operator can fix.
export async function alertAiDown(db: SupabaseClient, called: number, failed: number): Promise<void> {
  if (called < CALLS_BEFORE_ALERT || failed < called) return;
  await alertAdmin(db, "openai", `[오늘공고] OpenAI 호출 ${called}건이 모두 실패했습니다. 결제와 키를 확인하세요.`);
}
