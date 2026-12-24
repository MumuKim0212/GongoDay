import type { DecidedVerdict } from "./validate";

type StreamLine =
  | { t: "v"; id: string; v: DecidedVerdict; failed?: boolean }
  | { t: "limit"; count: number; checked: boolean }
  | { t: "done" };

export type RequestResult = { failedIds: string[]; note: string | null };

const CLIENT_TIMEOUT_MS = 45_000;

// Reads the verdict stream of /api/verdicts. failedIds holds every policy that is worth asking for again.
// Throws only when the caller aborts.
export async function requestVerdicts(
  ids: string[],
  signal: AbortSignal,
  onVerdict: (id: string, verdict: DecidedVerdict) => void,
  timeoutMs = CLIENT_TIMEOUT_MS,
): Promise<RequestResult> {
  const waiting = new Set(ids);
  const failed: string[] = [];
  let note: string | null = null;
  let limitUnknown = false;
  let done = false;

  let timedOut = false;
  const request = new AbortController();
  const abort = () => request.abort();
  const timer = setTimeout(() => {
    timedOut = true;
    abort();
  }, timeoutMs);
  signal.addEventListener("abort", abort);

  try {
    const res = await fetch("/api/verdicts", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ policyIds: ids }),
      signal: request.signal,
    });

    if (!res.ok || !res.body) {
      const body = (await res.json().catch(() => ({}))) as { error?: string };
      return { failedIds: ids, note: body.error ?? "판정하지 못했습니다. 잠시 후 다시 시도해 주세요." };
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";

    for (;;) {
      const chunk = await reader.read();
      if (chunk.done) break;

      buffer += decoder.decode(chunk.value, { stream: true });
      const lines = buffer.split("\n");
      buffer = lines.pop() ?? "";

      for (const text of lines) {
        if (text === "") continue;
        const msg = JSON.parse(text) as StreamLine;

        if (msg.t === "done") {
          done = true;
        } else if (msg.t === "limit") {
          limitUnknown = !msg.checked;
          note = msg.checked
            ? `오늘 AI 판정 한도에 걸려 ${msg.count}건은 판정하지 못했습니다. 한도는 자정에 초기화됩니다.`
            : `판정 한도를 확인하지 못해 ${msg.count}건은 판정하지 못했습니다. 잠시 후 다시 시도해 주세요.`;
        } else {
          waiting.delete(msg.id);
          if (msg.failed) failed.push(msg.id);
          else onVerdict(msg.id, msg.v);
        }
      }
    }
  } catch (e) {
    if (signal.aborted) throw e;
  } finally {
    clearTimeout(timer);
    signal.removeEventListener("abort", abort);
  }

  // Once the server is done, an id without an answer has closed or is over today's limit: asking again won't help.
  const missing = done && !limitUnknown ? [] : [...waiting];
  if (!done && missing.length > 0) {
    note = timedOut
      ? "판정이 오래 걸려 끝내지 못했습니다. 다시 시도해 주세요."
      : "연결이 끊겨 판정을 끝내지 못했습니다. 다시 시도해 주세요.";
  }
  return { failedIds: [...failed, ...missing], note };
}
