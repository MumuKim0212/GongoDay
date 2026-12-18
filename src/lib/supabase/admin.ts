import { createClient } from "@supabase/supabase-js";

import { SUPABASE_URL, serviceRoleKey } from "./env";

export function createAdminClient() {
  return createClient(SUPABASE_URL, serviceRoleKey(), {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
