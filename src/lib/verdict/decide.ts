import { checkGate, type PolicyConditions, type Profile } from "./gate";
import { callOpenAI, type Usage } from "./openai";
import { buildSourceText, type PolicySourceFields } from "./prompt";
import { validateVerdict, type DecidedVerdict } from "./validate";

const GATE_REASON = "입력하신 조건과 맞지 않는 항목이 있습니다.";
const AI_FAILED_REASON = "서버 오류로 적합도 판정에 실패했습니다.";
const AI_DISABLED_REASON = "AI 판정 기능이 잠시 꺼져 있어 직접 확인이 필요합니다.";

export function applyGate(policy: PolicyConditions, profile: Profile): DecidedVerdict | null {
  const gate = checkGate(policy, profile);
  if (gate.pass) return null;

  return {
    verdict: "ineligible",
    decided_by: "code",
    reason: GATE_REASON,
    quote: null,
    quote_verified: false,
    blockers: gate.blockers,
    checks: [],
  };
}

export function aiDisabledVerdict(): DecidedVerdict {
  return {
    verdict: "unclear",
    decided_by: "code",
    reason: AI_DISABLED_REASON,
    quote: null,
    quote_verified: false,
    blockers: [],
    checks: [],
  };
}

export async function callAndValidate(
  profileText: string,
  policy: PolicySourceFields,
): Promise<{ decided: DecidedVerdict; usage: Usage; failed: boolean; billed: boolean }> {
  const sourceText = buildSourceText(policy);
  const { data: raw, usage, billed } = await callOpenAI(profileText, sourceText);

  if (raw === null) {
    return {
      decided: {
        verdict: "unclear",
        decided_by: "ai",
        reason: AI_FAILED_REASON,
        quote: null,
        quote_verified: false,
        blockers: [],
        checks: [],
      },
      usage,
      failed: true,
      billed,
    };
  }

  const v = validateVerdict(raw, sourceText);
  const decided: DecidedVerdict = {
    verdict: v.verdict,
    decided_by: "ai",
    reason: v.reason,
    quote: v.quote,
    quote_verified: v.quote_verified,
    blockers: v.blockers,
    checks: v.checks,
  };
  return { decided, usage, failed: false, billed };
}
