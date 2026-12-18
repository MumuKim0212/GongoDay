import { createAdminClient } from "@/lib/supabase/admin";

const TOKEN_TTL_MS = 10 * 60 * 1000;

export async function createLinkToken(
  profileId: string,
): Promise<{ token: string } | { error: string }> {
  const token = crypto.randomUUID();
  const expiresAt = new Date(Date.now() + TOKEN_TTL_MS).toISOString();

  const { error } = await createAdminClient()
    .from("telegram_link_tokens")
    .insert({ token, profile_id: profileId, expires_at: expiresAt });

  if (error) return { error: error.message };
  return { token };
}

export function buildDeepLink(token: string): string {
  const username = process.env.TELEGRAM_BOT_USERNAME;
  return `https://t.me/${username}?start=${token}`;
}
