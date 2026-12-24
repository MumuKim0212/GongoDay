import { errorMessage, log } from "@/lib/log";

import { SYSTEM_PROMPT, buildUserText } from "./prompt";

export const MODEL = "gpt-5.4-mini";

const TIMEOUT_MS = 15_000;

const ENDPOINT = "https://api.openai.com/v1/chat/completions";

export const RESPONSE_SCHEMA = {
  type: "object",
  properties: {
    verdict: { type: "string", enum: ["eligible", "unclear", "ineligible"] },
    reason: { type: "string" },
    quote: { type: "string" },
    blockers: { type: "array", items: { type: "string" } },
    checks: { type: "array", items: { type: "string" } },
  },
  required: ["verdict", "reason", "quote", "blockers", "checks"],
  additionalProperties: false,
};

type ChatCompletionResponse = {
  choices?: { message?: { content?: string | null } }[];
  usage?: { prompt_tokens?: number; completion_tokens?: number };
};

export type Usage = { promptTokens: number; outputTokens: number };

const NO_USAGE: Usage = { promptTokens: 0, outputTokens: 0 };

// billed: false only when OpenAI certainly did no work. After a timeout it may still charge for the answer.
export async function callOpenAI(
  profileText: string,
  sourceText: string,
): Promise<{ data: unknown | null; usage: Usage; billed: boolean }> {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) {
    log.error("openai.failed", { reason: "no_api_key" });
    return { data: null, usage: NO_USAGE, billed: false };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);

  try {
    const res = await fetch(ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
      signal: controller.signal,
      body: JSON.stringify({
        model: MODEL,
        // The text includes the user's conditions. Without this, the OpenAI project setting decides whether to keep it.
        store: false,
        messages: [
          { role: "system", content: SYSTEM_PROMPT },
          { role: "user", content: buildUserText(profileText, sourceText) },
        ],
        response_format: {
          type: "json_schema",
          json_schema: { name: "verdict", strict: true, schema: RESPONSE_SCHEMA },
        },
      }),
    });

    if (!res.ok) {
      log.warn("openai.failed", { reason: "http_error", status: res.status });
      return { data: null, usage: NO_USAGE, billed: false };
    }

    const body = (await res.json()) as ChatCompletionResponse;
    const usage: Usage = {
      promptTokens: body.usage?.prompt_tokens ?? 0,
      outputTokens: body.usage?.completion_tokens ?? 0,
    };

    const text = body.choices?.[0]?.message?.content;
    if (typeof text !== "string") {
      log.warn("openai.failed", { reason: "empty_body" });
      return { data: null, usage, billed: true };
    }

    try {
      return { data: JSON.parse(text), usage, billed: true };
    } catch (e) {
      log.warn("openai.failed", { reason: "parse", message: errorMessage(e) });
      return { data: null, usage, billed: true };
    }
  } catch (e) {
    const timedOut = e instanceof Error && e.name === "AbortError";
    log.warn("openai.failed", {
      reason: timedOut ? "timeout" : "network",
      message: errorMessage(e),
    });
    return { data: null, usage: NO_USAGE, billed: true };
  } finally {
    clearTimeout(timer);
  }
}
