import { locateQuote } from "./normalize";

export type Verdict = "eligible" | "unclear" | "ineligible";

export type ValidatedVerdict = {
  verdict: Verdict;
  reason: string;
  quote: string | null;
  quote_verified: boolean;
  blockers: string[];
  checks: string[];
  highlight: { start: number; end: number } | null;
};

export type DecidedVerdict = {
  verdict: Verdict;
  decided_by: "code" | "ai";
  reason: string | null;
  quote: string | null;
  quote_verified: boolean;
  blockers: string[];
  checks: string[];
};

const VERDICTS: string[] = ["eligible", "unclear", "ineligible"];

const REASON_MAX = 200;

const CHECKS_MAX = 4;

export const UNREADABLE = "판정 결과를 읽지 못했습니다.";
export const QUOTE_NOT_FOUND = "근거를 원문에서 찾지 못했습니다.";

export function validateVerdict(raw: unknown, sourceText: string): ValidatedVerdict {
  if (typeof raw !== "object" || raw === null) return unclear(UNREADABLE);

  const fields = raw as Record<string, unknown>;
  if (typeof fields.verdict !== "string" || !VERDICTS.includes(fields.verdict)) {
    return unclear(UNREADABLE);
  }

  const verdict = fields.verdict as Verdict;
  const reason = sanitize(fields.reason);
  const blockers = toStringArray(fields.blockers).map(sanitize).filter((b) => b.length > 0);
  const checks =
    verdict === "unclear"
      ? toStringArray(fields.checks).map(sanitize).filter((c) => c.length > 0).slice(0, CHECKS_MAX)
      : [];
  const quote =
    typeof fields.quote === "string" && fields.quote.trim().length > 0 ? fields.quote : null;

  const highlight = quote === null ? null : locateQuote(sourceText, quote);
  if (highlight === null) {
    const saidUnclear = verdict === "unclear" && quote === null && reason.length > 0;
    return {
      verdict: "unclear",
      reason: saidUnclear ? reason : QUOTE_NOT_FOUND,
      quote: null,
      quote_verified: false,
      blockers,
      checks,
      highlight: null,
    };
  }

  return { verdict, reason, quote, quote_verified: true, blockers, checks, highlight };
}

function unclear(reason: string): ValidatedVerdict {
  return {
    verdict: "unclear",
    reason,
    quote: null,
    quote_verified: false,
    blockers: [],
    checks: [],
    highlight: null,
  };
}

function sanitize(value: unknown): string {
  if (typeof value !== "string") return "";
  const text = Array.from(value, (ch) => (ch < " " || ch === "\u007f" ? " " : ch))
    .join("")
    .replace(/\s+/g, " ")
    .trim();
  return text.length > REASON_MAX ? `${text.slice(0, REASON_MAX)}…` : text;
}

function toStringArray(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((v): v is string => typeof v === "string") : [];
}
