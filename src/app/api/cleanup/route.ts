import { NextResponse } from "next/server";

import { log } from "@/lib/log";
import { createAdminClient } from "@/lib/supabase/admin";

export const maxDuration = 60;

const RETENTION_DAYS = 90;

const TABLES = [
  { name: "verdict_runs", column: "created_at" },
  { name: "notify_runs", column: "created_at" },
  { name: "sync_runs", column: "started_at" },
  { name: "ai_quota", column: "day" },
] as const;

export async function POST(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret) {
    log.error("cleanup.rejected", { reason: "no_cron_secret" });
    return NextResponse.json({ error: "CRON_SECRET이 설정되지 않았습니다." }, { status: 503 });
  }
  if (req.headers.get("authorization") !== `Bearer ${secret}`) {
    log.warn("cleanup.rejected", { reason: "bad_auth" });
    return NextResponse.json({ error: "인증 실패" }, { status: 401 });
  }

  const db = createAdminClient();
  const cutoff = new Date(Date.now() - RETENTION_DAYS * 24 * 60 * 60 * 1000).toISOString();

  const deleted: Record<string, number> = {};
  for (const { name, column } of TABLES) {
    const { error, count } = await db
      .from(name)
      .delete({ count: "exact" })
      .lt(column, cutoff);
    if (error) {
      log.error("cleanup.delete_failed", { table: name, message: error.message });
      continue;
    }
    deleted[name] = count ?? 0;
  }

  log.info("cleanup.done", { cutoff, deleted });
  return NextResponse.json({ cutoff, deleted });
}
