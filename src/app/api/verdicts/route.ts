import { NextResponse } from "next/server";

import { log } from "@/lib/log";
import { onlyOpen } from "@/lib/policies/deadline";
import { PAGE_SIZE } from "@/lib/policies/query";
import { normalizeProfile } from "@/lib/profile/normalize";
import { alertAiDown, refundAiCalls, reserveAiCalls } from "@/lib/quota";
import { isAiEnabled } from "@/lib/settings";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { aiDisabledVerdict, applyGate, callAndValidate } from "@/lib/verdict/decide";
import type { PolicyConditions } from "@/lib/verdict/gate";
import { buildProfileText, type PolicySourceFields } from "@/lib/verdict/prompt";
import { SIGNATURE_COLUMNS, profileSignature } from "@/lib/verdict/signature";
import type { DecidedVerdict } from "@/lib/verdict/validate";

export const maxDuration = 60;

const MAX_BATCH = PAGE_SIZE;

const POLICY_COLUMNS = [
  "id",
  "title",
  "summary",
  "org_name",
  "eligibility_text",
  "criteria_text",
  "support_text",
  "income_text",
  "etc_text",
  "apply_period",
  "biz_period_etc",
  "age_min",
  "age_max",
  "is_nationwide",
  "region_sidos",
  "region_sigungu",
  "audiences",
  "eligibility_codes",
].join(",");

type PolicyRow = PolicySourceFields & PolicyConditions & { id: string };

const EMPTY_PROFILE_REASON = "판정에 쓸 조건이 비어 있습니다. 생년이나 사는 곳을 채워 주세요.";

export async function POST(req: Request) {
  const startedAt = Date.now();
  const body: unknown = await req.json().catch(() => ({}));
  const requested = Array.isArray((body as { policyIds?: unknown }).policyIds)
    ? ((body as { policyIds: unknown[] }).policyIds.filter((v): v is string => typeof v === "string"))
    : [];

  if (requested.length === 0) {
    return NextResponse.json({ error: "policyIds가 필요합니다." }, { status: 400 });
  }
  const policyIds = [...new Set(requested)].slice(0, MAX_BATCH);

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    log.warn("verdicts.no_session");
    return NextResponse.json(
      { error: "세션이 없어 판정할 수 없습니다. 새로고침한 뒤 다시 시도해 주세요." },
      { status: 401 },
    );
  }

  if (user.is_anonymous) {
    return NextResponse.json({ error: "로그인이 필요합니다." }, { status: 401 });
  }

  const { data: profileRow, error: profileError } = await supabase
    .from("profiles")
    .select(SIGNATURE_COLUMNS)
    .eq("id", user.id)
    .maybeSingle();

  if (profileError) {
    log.error("verdicts.profile_failed", { message: profileError.message });
    return NextResponse.json(
      { error: "내 조건을 읽지 못했습니다. 잠시 후 다시 시도해 주세요." },
      { status: 500 },
    );
  }
  if (!profileRow) {
    return NextResponse.json({ error: "먼저 내 조건을 입력해 주세요." }, { status: 400 });
  }

  const profile = normalizeProfile(profileRow);
  const signature = profileSignature(profile);
  const profileText = buildProfileText(profile);

  const { data: policyRows, error: policyError } = await onlyOpen(
    supabase.from("policies").select(POLICY_COLUMNS).in("id", policyIds),
  );

  if (policyError) {
    log.error("verdicts.policies_failed", { count: policyIds.length, message: policyError.message });
    return NextResponse.json(
      { error: "정책을 읽지 못했습니다. 잠시 후 다시 시도해 주세요." },
      { status: 500 },
    );
  }
  const policies = (policyRows ?? []) as unknown as PolicyRow[];

  const db = createAdminClient();
  const { data: cached, error: cacheError } = await db
    .from("verdicts")
    .select("policy_id, verdict, decided_by, reason, quote, quote_verified, blockers, checks")
    .eq("profile_signature", signature)
    .in("policy_id", policyIds);

  if (cacheError) {
    log.error("verdicts.cache_failed", { count: policyIds.length, message: cacheError.message });
  }

  const verdicts: Record<string, DecidedVerdict> = {};
  for (const row of cached ?? []) {
    const { policy_id, ...v } = row as { policy_id: string } & DecidedVerdict;
    verdicts[policy_id] = v;
  }

  const stats = {
    requested: policyIds.length,
    cached: Object.keys(verdicts).length,
    gate_blocked: 0,
    ai_called: 0,
    ai_failed: 0,
    prompt_tokens: 0,
    output_tokens: 0,
    cache_error: Boolean(cacheError),
    save_error: null as string | null,
  };

  const aiEnabled = await isAiEnabled();

  const toSave: (DecidedVerdict & { policy_id: string })[] = [];
  const forAi: PolicyRow[] = [];

  for (const policy of policies) {
    if (verdicts[policy.id]) continue;

    const gated = applyGate(policy, profile);
    if (gated !== null) {
      stats.gate_blocked++;
      verdicts[policy.id] = gated;
      toSave.push({ ...gated, policy_id: policy.id });
      continue;
    }

    if (profileText === "") {
      verdicts[policy.id] = {
        verdict: "unclear",
        decided_by: "code",
        reason: EMPTY_PROFILE_REASON,
        quote: null,
        quote_verified: false,
        blockers: [],
        checks: [],
      };
      continue;
    }

    if (!aiEnabled) {
      verdicts[policy.id] = aiDisabledVerdict();
      continue;
    }

    forAi.push(policy);
  }

  const granted = await reserveAiCalls(db, user.id, forAi.length);
  const judgeable = forAi.slice(0, granted ?? 0);
  const overLimit = forAi.length - judgeable.length;

  stats.ai_called = judgeable.length;

  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      let open = true;
      const line = (obj: unknown) => {
        if (!open) return;
        try {
          controller.enqueue(encoder.encode(`${JSON.stringify(obj)}\n`));
        } catch {
          open = false;
        }
      };

      for (const [id, v] of Object.entries(verdicts)) line({ t: "v", id, v });
      if (overLimit > 0) line({ t: "limit", count: overLimit, checked: granted !== null });

      let unbilled = 0;
      await Promise.all(
        judgeable.map(async (policy) => {
          const { decided, usage, failed, billed } = await callAndValidate(profileText, policy);
          if (!billed) unbilled++;

          stats.prompt_tokens += usage.promptTokens;
          stats.output_tokens += usage.outputTokens;

          if (failed) {
            stats.ai_failed++;
            line({ t: "v", id: policy.id, failed: true, v: decided });
            return;
          }

          toSave.push({ ...decided, policy_id: policy.id });
          line({ t: "v", id: policy.id, v: decided });
        }),
      );

      await refundAiCalls(db, user.id, unbilled);

      if (toSave.length > 0) {
        const { error } = await db.from("verdicts").upsert(
          toSave.map((row) => ({ ...row, profile_signature: signature })),
          { onConflict: "policy_id,profile_signature" },
        );
        if (error) {
          stats.save_error = error.message;
          log.error("verdicts.save_failed", { count: toSave.length, message: error.message });
        }
      }

      const durationMs = Date.now() - startedAt;

      log.info("verdicts.batch", { ...stats, durationMs });

      const { error: ledgerError } = await db.from("verdict_runs").insert({
        requested_by: user.id,
        was_anonymous: Boolean(user.is_anonymous),
        profile_signature: signature,
        requested: stats.requested,
        cached: stats.cached,
        gate_blocked: stats.gate_blocked,
        ai_called: stats.ai_called,
        ai_failed: stats.ai_failed,
        prompt_tokens: stats.prompt_tokens,
        output_tokens: stats.output_tokens,
        cache_error: stats.cache_error,
        save_error: stats.save_error !== null,
        duration_ms: durationMs,
      });
      if (ledgerError) {
        log.warn("verdicts.ledger_failed", { message: ledgerError.message });
      }
      await alertAiDown(db, stats.ai_called, stats.ai_failed);

      line({ t: "done", stats });
      controller.close();
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "application/x-ndjson; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Accel-Buffering": "no",
    },
  });
}
