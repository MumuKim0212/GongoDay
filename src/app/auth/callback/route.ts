import { NextResponse } from "next/server";

import { log } from "@/lib/log";
import { safeRedirectPath } from "@/lib/redirect";
import { createClient } from "@/lib/supabase/server";

export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get("code");
  const next = searchParams.get("next");
  const redirectTo = safeRedirectPath(next, "/profile");

  if (code) {
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
      return NextResponse.redirect(`${origin}${redirectTo}`);
    }
    log.error("auth.callback_failed", { message: error.message });
  } else {
    log.warn("auth.callback_missing_code");
  }

  return NextResponse.redirect(
    `${origin}/login?error=confirm_failed&redirect=${encodeURIComponent(redirectTo)}`,
  );
}
