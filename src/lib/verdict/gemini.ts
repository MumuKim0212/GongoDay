import { errorMessage, log } from "@/lib/log";

import { SYSTEM_PROMPT, buildUserText } from "./prompt";

const MODEL = "gemini-3.5-flash";

const TIMEOUT_MS = 15_000;

const ENDPOINT = `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`;

export const RESPONSE_SCHEMA = {
  type: "OBJECT",
  properties: {
    verdict: { type: "STRING", enum: ["eligible", "unclear", "ineligible"] },
    reason: { type: "STRING" },
    quote: { type: "STRING" },
    blockers: { type: "ARRAY", items: { type: "STRING" } },
    checks: { type: "ARRAY", items: { type: "STRING" } },
  },
  required: ["verdict", "reason", "quote", "blockers", "checks"],
};

type GenerateContentResponse = {
  candidates?: { content?: { parts?: { text?: string }[] } }[];
  usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number };
};

export type Usage = { promptTokens: number; outputTokens: number };

const NO_USAGE: Usage = { promptTokens: 0, outputTokens: 0 };

export async function callGemini(
  profileText: string,
  sourceText: string,
): Promise<{ data: unknown | null; usage: Usage }> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    log.error("gemini.failed", { reason: "no_api_key" });
    return { data: null, usage: NO_USAGE };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);

  try {
    const res = await fetch(ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
      signal: controller.signal,
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: SYSTEM_PROMPT }] },
        contents: [{ role: "user", parts: [{ text: buildUserText(profileText, sourceText) }] }],
        generationConfig: {
          temperature: 0,
          responseMimeType: "application/json",
          responseSchema: RESPONSE_SCHEMA,
        },
      }),
    });

    if (!res.ok) {
      log.warn("gemini.failed", { reason: "http_error", status: res.status });
      return { data: null, usage: NO_USAGE };
    }

    const body = (await res.json()) as GenerateContentResponse;
    const usage: Usage = {
      promptTokens: body.usageMetadata?.promptTokenCount ?? 0,
      outputTokens: body.usageMetadata?.candidatesTokenCount ?? 0,
    };

    const text = body.candidates?.[0]?.content?.parts?.[0]?.text;
    if (typeof text !== "string") {
      log.warn("gemini.failed", { reason: "empty_body" });
      return { data: null, usage };
    }

    try {
      return { data: JSON.parse(text), usage };
    } catch (e) {
      log.warn("gemini.failed", { reason: "parse", message: errorMessage(e) });
      return { data: null, usage };
    }
  } catch (e) {
    const timedOut = e instanceof Error && e.name === "AbortError";
    log.warn("gemini.failed", {
      reason: timedOut ? "timeout" : "network",
      message: errorMessage(e),
    });
    return { data: null, usage: NO_USAGE };
  } finally {
    clearTimeout(timer);
  }
}
