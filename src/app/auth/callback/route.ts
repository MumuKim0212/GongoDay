import { NextResponse } from "next/server";

import { log } from "@/lib/log";
import { safeRedirectPath } from "@/lib/redirect";
import { carryScraps } from "@/lib/scraps";
import { createClient } from "@/lib/supabase/server";

// Target of Supabase's default mail templates. Our own templates go to /auth/confirm.
export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get("code");
  const next = safeRedirectPath(searchParams.get("next"), "/profile");
  const back = next === "/reset-password" ? "/reset-password" : "/login";

  if (!code) {
    log.warn("auth.callback_missing_code", { code: searchParams.get("error_code") });
    return NextResponse.redirect(`${origin}${back}?error=link_expired`);
  }

  const supabase = await createClient();
  const { error } = await carryScraps(supabase, () => supabase.auth.exchangeCodeForSession(code));
  if (!error) return NextResponse.redirect(`${origin}${next}`);

  // Supabase hands out a code only after accepting the link, so the address itself is confirmed.
  // What is missing is the cookie of the browser that asked for the mail.
  log.warn("auth.callback_failed", { code: error.code });
  return NextResponse.redirect(`${origin}${back}?error=other_browser`);
}
