import type { SetAllCookies } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";

import { log } from "@/lib/log";

type CookieStore = {
  getAll: () => { name: string; value: string }[];
  setAll: SetAllCookies;
};

// The auth server was busy (409: many refreshes of one session at once) or failing. The session is still valid.
const isTemporary = (status: number) => status === 409 || status === 429 || status >= 500;

// Shared by every client that reads or writes the session cookie.
export function sessionOptions(cookies: CookieStore) {
  let refreshFailed = false;

  return {
    cookieOptions: { httpOnly: true, secure: process.env.NODE_ENV === "production" },
    global: {
      fetch: async (input: RequestInfo | URL, init?: RequestInit) => {
        const res = await fetch(input, init);
        if (!String(input).includes("grant_type=refresh_token") || !isTemporary(res.status)) return res;
        refreshFailed = true;
        // auth-js retries a 5xx for up to 30 seconds while the visitor waits. A 429 it gives up on at once.
        return new Response(res.body, { status: 429 });
      },
    },
    cookies: {
      getAll: cookies.getAll,
      // auth-js drops the session after a 429. Keep the cookie unless a new sign-in replaces it.
      setAll: (...args: Parameters<SetAllCookies>) => {
        if (refreshFailed && args[0].every(({ value }) => value === "")) return;
        return cookies.setAll(...args);
      },
    },
  };
}

export type SessionUser = { id: string; email: string | null; isAnonymous: boolean };

// Verifies the access token locally, so a page view costs no auth request.
// A revoked session stays readable until its token expires (1 hour): writes must call auth.getUser() instead.
export async function sessionUser(supabase: SupabaseClient): Promise<SessionUser | null> {
  const { data, error } = await supabase.auth.getClaims();
  if (error) log.warn("auth.session_failed", { message: error.message });
  if (!data) return null;
  const { sub, email, is_anonymous } = data.claims;
  return { id: sub, email: email || null, isAnonymous: is_anonymous === true };
}
