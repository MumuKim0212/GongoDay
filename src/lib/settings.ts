import { createAdminClient } from "@/lib/supabase/admin";

const TTL_MS = 60_000;

let cached: { aiEnabled: boolean; expiresAt: number } | null = null;

export async function isAiEnabled(): Promise<boolean> {
  if (cached && cached.expiresAt > Date.now()) return cached.aiEnabled;

  const db = createAdminClient();
  const { data, error } = await db.from("app_settings").select("ai_enabled").eq("id", true).maybeSingle();

  const aiEnabled = error || !data ? true : Boolean((data as { ai_enabled: boolean }).ai_enabled);

  cached = { aiEnabled, expiresAt: Date.now() + TTL_MS };
  return aiEnabled;
}

export async function setAiEnabled(value: boolean): Promise<{ error: string | null }> {
  const db = createAdminClient();
  const { error } = await db.from("app_settings").update({ ai_enabled: value }).eq("id", true);

  if (error) return { error: error.message };

  cached = { aiEnabled: value, expiresAt: Date.now() + TTL_MS };
  return { error: null };
}
