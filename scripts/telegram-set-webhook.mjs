import { env } from "./env.mjs";

const siteUrl = process.env.SYNC_URL ?? "https://gongoday.vercel.app";
const webhookUrl = `${siteUrl}/api/telegram/webhook`;

const res = await fetch(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/setWebhook`, {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({
    url: webhookUrl,
    secret_token: env.TELEGRAM_WEBHOOK_SECRET,
  }),
});

const body = await res.json();
console.log(JSON.stringify(body, null, 2));
if (!body.ok) process.exit(1);
