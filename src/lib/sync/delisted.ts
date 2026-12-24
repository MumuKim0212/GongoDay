import type { SupabaseClient } from "@supabase/supabase-js";

import { log } from "@/lib/log";

const MIN_AGE_MS = 3 * 24 * 60 * 60 * 1000;

const MAX_SHARE = 0.1;

// A policy missing from two full passes in a row and unseen for three days has left the source.
export function delistCutoff(passes: string[], now = Date.now()): string | null {
  // passes: when the full passes before this one finished, newest first. A row last fetched before the
  // second one ended was missed by both the previous pass and this one.
  const beforePrevious = passes[1];
  if (beforePrevious === undefined) return null;
  return new Date(Math.min(Date.parse(beforePrevious), now - MIN_AGE_MS)).toISOString();
}

// Call right after a full pass, before its own sync_runs row is closed.
export async function markDelisted(db: SupabaseClient, source: string, listed: number): Promise<void> {
  const { data: passes, error: passError } = await db
    .from("sync_runs")
    .select("finished_at")
    .eq("source", source)
    .eq("last_page", 0)
    .is("error", null)
    .not("finished_at", "is", null)
    .order("finished_at", { ascending: false })
    .limit(2);
  if (passError) throw new Error(`이전 순회 조회 실패: ${passError.message}`);

  const cutoff = delistCutoff((passes ?? []).map((p) => p.finished_at as string));
  if (cutoff === null) return;

  const { count, error: countError } = await db
    .from("policies")
    .select("id", { count: "exact", head: true })
    .eq("source", source)
    .is("closed_reason", null)
    .lt("fetched_at", cutoff);
  if (countError) throw new Error(`삭제된 공고 조회 실패: ${countError.message}`);
  if (!count) return;

  // Hiding by mistake is worse than showing by mistake: a jump this large points at the source, not at the policies.
  if (count > listed * MAX_SHARE) throw new Error(`사라진 공고가 너무 많아 닫지 않았습니다: ${count}건`);

  const { error } = await db
    .from("policies")
    .update({ closed_reason: "delisted" })
    .eq("source", source)
    .is("closed_reason", null)
    .lt("fetched_at", cutoff);
  if (error) throw new Error(`삭제된 공고 표시 실패: ${error.message}`);
  log.info("sync.delisted", { source, count, cutoff });
}
