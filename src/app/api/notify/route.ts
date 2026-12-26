import { NextResponse } from "next/server";

import { alertAdmin } from "@/lib/alert";
import { errorMessage, log } from "@/lib/log";
import { runNotifyBatch, type NotifyPolicy, type NotifyStats, type Recipient, type VerdictRow } from "@/lib/notify/batch";
import { onlyClosed, onlyOpen } from "@/lib/policies/deadline";
import { normalizeProfile } from "@/lib/profile/normalize";
import { alertAiDown, refundAiCalls, reserveAiCalls } from "@/lib/quota";
import { isAiEnabled } from "@/lib/settings";
import { createAdminClient } from "@/lib/supabase/admin";
import { callAndValidate } from "@/lib/verdict/decide";
import { scoreLabel } from "@/lib/verdict/score";
import { SIGNATURE_COLUMNS } from "@/lib/verdict/signature";
import type { DecidedVerdict } from "@/lib/verdict/validate";
import { sendMessage } from "@/lib/telegram/client";

export const maxDuration = 60;

const MAX_POLICIES = 50;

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

export async function POST(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret) {
    log.error("notify.rejected", { reason: "no_cron_secret" });
    return NextResponse.json({ error: "CRON_SECRET이 설정되지 않았습니다." }, { status: 503 });
  }
  if (req.headers.get("authorization") !== `Bearer ${secret}`) {
    log.warn("notify.rejected", { reason: "bad_auth" });
    return NextResponse.json({ error: "인증 실패" }, { status: 401 });
  }

  const startedAt = Date.now();
  const { origin } = new URL(req.url);
  const db = createAdminClient();

  const { data: run, error: runError } = await db
    .from("notify_runs")
    .insert({ started_at: new Date().toISOString() })
    .select("id")
    .single();
  if (runError) log.error("notify.run_row_failed", { message: runError.message });
  const runId: string | undefined = run?.id;

  const stats: NotifyStats = {
    policiesFound: 0,
    checked: 0,
    recipients: 0,
    aiCalled: 0,
    aiFailed: 0,
    sent: 0,
    sendFailed: 0,
    promptTokens: 0,
    outputTokens: 0,
  };

  const fail = async (event: string, message: string, shown: string) => {
    log.error(event, { message });
    await finishRun(db, runId, { ...toRunFields(stats), error: message });
    await alertAdmin(db, "notify", `[오늘공고] 알림 배치 실패: ${shown}`);
    return NextResponse.json({ error: shown }, { status: 500 });
  };

  const { error: expireError } = await onlyClosed(
    db.from("policies").update({ notify_checked_at: new Date().toISOString() }).is("notify_checked_at", null),
  );
  if (expireError) log.error("notify.expire_failed", { message: expireError.message });

  const { data: policyRows, error: policyError } = await onlyOpen(
    db.from("policies").select(POLICY_COLUMNS).is("notify_checked_at", null),
  )
    .order("created_at", { ascending: true })
    .limit(MAX_POLICIES + 1);

  if (policyError) return fail("notify.policies_failed", policyError.message, "정책을 읽지 못했습니다.");

  const fetched = (policyRows ?? []) as unknown as NotifyPolicy[];
  const lastPage = fetched.length <= MAX_POLICIES;
  const policies = lastPage ? fetched : fetched.slice(0, MAX_POLICIES);
  stats.policiesFound = policies.length;

  if (policies.length === 0) {
    await finishRun(db, runId, toRunFields(stats));
    return NextResponse.json({ ...stats, done: true });
  }

  const { data: recipientRows, error: recipientError } = await db
    .from("profiles")
    .select(`${SIGNATURE_COLUMNS}, id, telegram_chat_id, telegram_notify_min_score`)
    .not("telegram_chat_id", "is", null)
    .not("telegram_notify_min_score", "is", null);
  if (recipientError) return fail("notify.recipients_failed", recipientError.message, "수신자를 읽지 못했습니다.");
  const recipients: Recipient[] = ((recipientRows ?? []) as unknown as Recipient[]).map((r) => ({
    ...normalizeProfile(r),
    id: r.id,
    telegram_chat_id: r.telegram_chat_id,
    telegram_notify_min_score: r.telegram_notify_min_score,
  }));
  stats.recipients = recipients.length;

  if (recipients.length === 0) {
    stats.checked = await markChecked(db, policies.map((p) => p.id));
    await finishRun(db, runId, toRunFields(stats));
    return NextResponse.json({ ...stats, done: lastPage });
  }

  // While AI is off the policies wait. Marked as checked now, they would never be judged for these recipients.
  if (!(await isAiEnabled())) {
    await finishRun(db, runId, toRunFields(stats));
    return NextResponse.json({ ...stats, done: true });
  }

  try {
    await runNotifyBatch(policies, recipients, stats, {
      elapsedMs: () => Date.now() - startedAt,
      loadCache: async (policyIds, signatures) => {
        const { data, error } = await db
          .from("verdicts")
          .select(
            "policy_id, profile_signature, verdict, decided_by, reason, quote, quote_verified, blockers, checks",
          )
          .in("policy_id", policyIds)
          .in("profile_signature", signatures);
        if (error) throw new Error(`판정 캐시 조회 실패: ${error.message}`);
        return (data ?? []) as unknown as VerdictRow[];
      },
      loadSent: async (policyIds, profileIds) => {
        const { data, error } = await db
          .from("telegram_notified")
          .select("policy_id, profile_id")
          .in("policy_id", policyIds)
          .in("profile_id", profileIds);
        if (error) throw new Error(`발송 이력 조회 실패: ${error.message}`);
        return data ?? [];
      },
      reserve: async (want) => (await reserveAiCalls(db, null, want)) ?? 0,
      refund: (count) => refundAiCalls(db, null, count),
      judge: (profileText, policy) => callAndValidate(profileText, policy),
      saveVerdicts: async (rows) => {
        const { error } = await db.from("verdicts").upsert(rows, { onConflict: "policy_id,profile_signature" });
        if (error) log.error("notify.save_failed", { count: rows.length, message: error.message });
      },
      send: async (recipient, policy, verdict) => {
        const result = await sendMessage(recipient.telegram_chat_id, formatMessage(policy, verdict, origin));
        if (result.ok) return "sent";
        log.warn("notify.send_failed", { profileId: recipient.id, reason: result.reason, retry: result.retry });
        return result.retry ? "retry" : "rejected";
      },
      recordSent: async (policyId, profileId) => {
        const { error } = await db
          .from("telegram_notified")
          .upsert(
            { policy_id: policyId, profile_id: profileId },
            { onConflict: "policy_id,profile_id", ignoreDuplicates: true },
          );
        if (error) log.error("notify.mark_sent_failed", { message: error.message });
      },
      markChecked: (ids) => markChecked(db, ids),
    });
  } catch (e) {
    return fail("notify.failed", errorMessage(e), "알림 배치가 중단됐습니다.");
  }

  await finishRun(db, runId, toRunFields(stats));
  await alertAiDown(db, stats.aiCalled, stats.aiFailed);

  const done = lastPage && stats.checked === policies.length;
  const durationMs = Date.now() - startedAt;
  log.info("notify.batch", { ...stats, done, durationMs });

  return NextResponse.json({ ...stats, done });
}

async function markChecked(db: ReturnType<typeof createAdminClient>, ids: string[]): Promise<number> {
  if (ids.length === 0) return 0;
  const { error } = await db
    .from("policies")
    .update({ notify_checked_at: new Date().toISOString() })
    .in("id", ids);
  if (error) {
    log.error("notify.mark_checked_failed", { count: ids.length, message: error.message });
    return 0;
  }
  return ids.length;
}

function toRunFields(stats: NotifyStats) {
  return {
    policies_found: stats.policiesFound,
    checked: stats.checked,
    recipients: stats.recipients,
    ai_called: stats.aiCalled,
    ai_failed: stats.aiFailed,
    sent: stats.sent,
    send_failed: stats.sendFailed,
    prompt_tokens: stats.promptTokens,
    output_tokens: stats.outputTokens,
  };
}

async function finishRun(
  db: ReturnType<typeof createAdminClient>,
  runId: string | undefined,
  fields: Record<string, unknown>,
): Promise<void> {
  if (!runId) return;
  const { error } = await db
    .from("notify_runs")
    .update({ finished_at: new Date().toISOString(), ...fields })
    .eq("id", runId);
  if (error) log.warn("notify.run_update_failed", { message: error.message });
}

function formatMessage(policy: NotifyPolicy, verdict: DecidedVerdict, origin: string): string {
  const lines = [`[${scoreLabel(verdict)}] <b>${escapeHtml(policy.title)}</b>`];
  if (verdict.checks.length > 0) {
    const more = verdict.checks.length - 1;
    lines.push(`확인할 것: ${escapeHtml(verdict.checks[0])}${more > 0 ? ` (외 ${more}개)` : ""}`);
  }
  if (verdict.reason) lines.push(escapeHtml(verdict.reason));
  lines.push("", `상세: ${origin}/policies/${policy.id}`);
  return lines.join("\n");
}

function escapeHtml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}
