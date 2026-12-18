import { errorMessage } from "@/lib/log";

const TIMEOUT_MS = 5_000;

export type SendResult = { ok: true } | { ok: false; reason: string };

export async function sendMessage(chatId: string, text: string): Promise<SendResult> {
  const botToken = process.env.TELEGRAM_BOT_TOKEN;
  if (!botToken) return { ok: false, reason: "no_bot_token" };

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);

  try {
    const res = await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: controller.signal,
      body: JSON.stringify({
        chat_id: chatId,
        text,
        parse_mode: "HTML",
        disable_web_page_preview: true,
      }),
    });

    if (!res.ok) {
      return { ok: false, reason: `http_${res.status}` };
    }
    return { ok: true };
  } catch (e) {
    const timedOut = e instanceof Error && e.name === "AbortError";
    return { ok: false, reason: timedOut ? "timeout" : `network:${errorMessage(e)}` };
  } finally {
    clearTimeout(timer);
  }
}
