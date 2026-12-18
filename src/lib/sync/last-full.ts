import type { SupabaseClient } from "@supabase/supabase-js";

export async function lastFullSync(
  db: SupabaseClient,
): Promise<{ youth: string | null; gov24: string | null }> {
  const { data } = await db
    .from("sync_runs")
    .select("source, finished_at")
    .is("error", null)
    .not("finished_at", "is", null)
    .eq("last_page", 0)
    .order("finished_at", { ascending: false })
    .limit(50);

  const out: { youth: string | null; gov24: string | null } = { youth: null, gov24: null };
  for (const r of data ?? []) {
    const key = r.source as "youth" | "gov24";
    if (key in out && out[key] === null) out[key] = r.finished_at as string;
  }
  return out;
}
