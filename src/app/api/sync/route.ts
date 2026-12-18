import { NextResponse } from "next/server";

import { log } from "@/lib/log";
import { isSourceName, runSync } from "@/lib/sync/run";

export const maxDuration = 60;

export async function POST(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret) {
    log.error("sync.rejected", { reason: "no_cron_secret" });
    return NextResponse.json({ error: "CRON_SECRET이 설정되지 않았습니다." }, { status: 503 });
  }
  if (req.headers.get("authorization") !== `Bearer ${secret}`) {
    log.warn("sync.rejected", { reason: "bad_auth" });
    return NextResponse.json({ error: "인증 실패" }, { status: 401 });
  }

  const body: unknown = await req.json().catch(() => ({}));
  const source = (body as { source?: unknown }).source;
  if (!isSourceName(source)) {
    log.warn("sync.rejected", { reason: "bad_source", source: String(source) });
    return NextResponse.json({ error: "source는 youth 또는 gov24" }, { status: 400 });
  }

  const result = await runSync(source, "cron");
  return NextResponse.json(result, { status: result.error ? 500 : 200 });
}
