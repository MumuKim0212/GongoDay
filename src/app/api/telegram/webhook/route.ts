import { NextResponse } from "next/server";

import { log } from "@/lib/log";
import { createAdminClient } from "@/lib/supabase/admin";
import { sendMessage } from "@/lib/telegram/client";

const START_PATTERN = /^\/start\s+(\S+)/;

export async function POST(req: Request) {
  const secret = process.env.TELEGRAM_WEBHOOK_SECRET;
  if (!secret) {
    log.error("telegram.webhook_rejected", { reason: "no_webhook_secret" });
    return NextResponse.json({ error: "TELEGRAM_WEBHOOK_SECRET이 설정되지 않았습니다." }, { status: 503 });
  }
  if (req.headers.get("x-telegram-bot-api-secret-token") !== secret) {
    log.warn("telegram.webhook_rejected", { reason: "bad_secret" });
    return NextResponse.json({ error: "인증 실패" }, { status: 401 });
  }

  const body: unknown = await req.json().catch(() => null);
  const message = (body as { message?: { text?: string; chat?: { id?: number } } } | null)?.message;
  const text = message?.text;
  const chatId = message?.chat?.id;

  if (typeof text !== "string" || typeof chatId !== "number") {
    return NextResponse.json({ ok: true });
  }

  const match = START_PATTERN.exec(text);
  if (!match) {
    await sendMessage(String(chatId), "연결 링크를 사이트에서 다시 눌러주세요.");
    return NextResponse.json({ ok: true });
  }

  const token = match[1];
  const db = createAdminClient();

  const { data: tokenRow, error: tokenError } = await db
    .from("telegram_link_tokens")
    .select("profile_id, expires_at, used_at")
    .eq("token", token)
    .maybeSingle();

  if (tokenError) {
    log.error("telegram.webhook_lookup_failed", { message: tokenError.message });
    await sendMessage(String(chatId), "연결 중 오류가 발생했습니다. 잠시 후 다시 시도해 주세요.");
    return NextResponse.json({ ok: true });
  }

  const expired = tokenRow !== null && new Date(tokenRow.expires_at).getTime() < Date.now();
  if (tokenRow === null || tokenRow.used_at !== null || expired) {
    await sendMessage(String(chatId), "연결 링크가 만료되었거나 이미 사용되었습니다. 사이트에서 다시 시도해 주세요.");
    return NextResponse.json({ ok: true });
  }

  const { error: profileError } = await db
    .from("profiles")
    .upsert({ id: tokenRow.profile_id, telegram_chat_id: String(chatId) }, { onConflict: "id" });

  if (profileError) {
    log.error("telegram.webhook_link_failed", { message: profileError.message });
    await sendMessage(
      String(chatId),
      "이 텔레그램 계정은 이미 다른 계정에 연결되어 있습니다. 그쪽에서 연동을 해제한 뒤 다시 시도해 주세요.",
    );
    return NextResponse.json({ ok: true });
  }

  await db.from("telegram_link_tokens").update({ used_at: new Date().toISOString() }).eq("token", token);

  await sendMessage(
    String(chatId),
    "연결되었습니다. 사이트의 내 조건 페이지에서 알림 받을 최소 점수를 설정해 주세요.",
  );

  log.info("telegram.linked", { profileId: tokenRow.profile_id });
  return NextResponse.json({ ok: true });
}
