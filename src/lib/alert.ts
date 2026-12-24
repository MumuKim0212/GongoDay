import type { SupabaseClient } from "@supabase/supabase-js";

import { log } from "@/lib/log";
import { sendMessage } from "@/lib/telegram/client";

// Tells the operator on Telegram, at most once per key and day. Does nothing without ADMIN_TELEGRAM_CHAT_ID.
export async function alertAdmin(db: SupabaseClient, key: string, text: string): Promise<void> {
  const chatId = process.env.ADMIN_TELEGRAM_CHAT_ID;
  if (!chatId) return;

  // The insert returns a row only for the first caller of the day.
  const day = new Date().toISOString().slice(0, 10);
  const { data, error } = await db
    .from("admin_alerts")
    .upsert({ key, day }, { onConflict: "key,day", ignoreDuplicates: true })
    .select("key");
  if (error) log.error("alert.record_failed", { key, message: error.message });
  if (data?.length === 0) return;

  const result = await sendMessage(chatId, text);
  if (!result.ok) log.error("alert.send_failed", { key, reason: result.reason });
}
