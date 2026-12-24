import { createClient } from "@supabase/supabase-js";
import type { Page } from "playwright";

import { env } from "./env.mjs";

const { auth } = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const created: string[] = [];

// Signs the browser in as a new member and leaves it on /profile. No mail is sent.
export async function signInAsNewMember(page: Page, base: string): Promise<void> {
  const email = `check-${crypto.randomUUID()}@example.com`;
  const password = crypto.randomUUID();
  const { data, error } = await auth.admin.createUser({ email, password, email_confirm: true });
  if (error) throw new Error(`임시 회원을 만들지 못했습니다: ${error.message}`);
  created.push(data.user.id);

  await page.goto(`${base}/login`, { waitUntil: "networkidle" });
  await page.locator('input[name="email"]').fill(email);
  await page.locator('input[name="password"]').fill(password);
  await page.locator('button[type="submit"]').click();
  await page.waitForURL(`${base}/profile`, { waitUntil: "networkidle", timeout: 20_000 });
}

export async function removeMembers(): Promise<void> {
  for (const id of created.splice(0)) {
    const { error } = await auth.admin.deleteUser(id);
    if (error && error.status !== 404) console.log(`임시 회원 ${id}를 지우지 못했습니다: ${error.message}`);
  }
}

// A check that throws must not leave its members behind.
process.on("uncaughtException", async (e) => {
  console.error(e);
  await removeMembers();
  process.exit(1);
});
