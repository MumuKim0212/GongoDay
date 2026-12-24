import { applyGate } from "@/lib/verdict/decide";
import type { PolicyConditions, Profile } from "@/lib/verdict/gate";
import type { Usage } from "@/lib/verdict/openai";
import { buildProfileText, type PolicySourceFields } from "@/lib/verdict/prompt";
import { scoreOf } from "@/lib/verdict/score";
import { profileSignature } from "@/lib/verdict/signature";
import type { DecidedVerdict } from "@/lib/verdict/validate";

export const POLICY_CHUNK = 5;

export const AI_CONCURRENCY = 10;

export const AI_CUTOFF_MS = 30_000;

export const SEND_CUTOFF_MS = 50_000;

export type NotifyPolicy = PolicySourceFields & PolicyConditions & { id: string };

export type Recipient = Profile & { id: string; telegram_chat_id: string; telegram_notify_min_score: number };

export type VerdictRow = DecidedVerdict & { policy_id: string; profile_signature: string };

export type NotifyStats = {
  policiesFound: number;
  checked: number;
  recipients: number;
  aiCalled: number;
  aiFailed: number;
  sent: number;
  sendFailed: number;
  promptTokens: number;
  outputTokens: number;
};

// retry: try again on the next run. rejected: this message will never arrive.
export type SendOutcome = "sent" | "retry" | "rejected";

export type NotifyDeps = {
  elapsedMs: () => number;
  loadCache: (policyIds: string[], signatures: string[]) => Promise<VerdictRow[]>;
  loadSent: (policyIds: string[], profileIds: string[]) => Promise<{ policy_id: string; profile_id: string }[]>;
  reserve: (want: number) => Promise<number>;
  refund: (count: number) => Promise<void>;
  judge: (
    profileText: string,
    policy: NotifyPolicy,
  ) => Promise<{ decided: DecidedVerdict; usage: Usage; failed: boolean; billed: boolean }>;
  saveVerdicts: (rows: VerdictRow[]) => Promise<void>;
  send: (
    recipient: Recipient,
    policy: NotifyPolicy,
    verdict: DecidedVerdict,
    score: number,
  ) => Promise<SendOutcome>;
  recordSent: (policyId: string, profileId: string) => Promise<void>;
  markChecked: (policyIds: string[]) => Promise<number>;
};

type SignatureGroup = { profile: Profile; profileText: string; recipients: Recipient[] };

type Job = { policy: NotifyPolicy; signature: string; group: SignatureGroup };

type Ready = { policy: NotifyPolicy; verdict: DecidedVerdict; group: SignatureGroup };

function chunks<T>(items: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

export async function runNotifyBatch(
  policies: NotifyPolicy[],
  recipients: Recipient[],
  stats: NotifyStats,
  deps: NotifyDeps,
): Promise<void> {
  const groups = new Map<string, SignatureGroup>();
  for (const r of recipients) {
    const signature = profileSignature(r);
    let group = groups.get(signature);
    if (!group) {
      group = { profile: r, profileText: buildProfileText(r), recipients: [] };
      groups.set(signature, group);
    }
    group.recipients.push(r);
  }

  const paused = new Set<string>();
  for (const chunk of chunks(policies, POLICY_CHUNK)) {
    if (deps.elapsedMs() >= SEND_CUTOFF_MS) return;
    await processChunk(chunk, groups, recipients, paused, stats, deps);
  }
}

async function processChunk(
  chunk: NotifyPolicy[],
  groups: Map<string, SignatureGroup>,
  recipients: Recipient[],
  paused: Set<string>,
  stats: NotifyStats,
  deps: NotifyDeps,
): Promise<void> {
  const policyIds = chunk.map((p) => p.id);

  const cache = new Map<string, DecidedVerdict>();
  for (const signatures of chunks([...groups.keys()], 100)) {
    for (const row of await deps.loadCache(policyIds, signatures)) {
      cache.set(`${row.policy_id}:${row.profile_signature}`, row);
    }
  }

  const sent = new Set<string>();
  for (const part of chunks(recipients, 100)) {
    const rows = await deps.loadSent(
      policyIds,
      part.map((r) => r.id),
    );
    for (const row of rows) sent.add(`${row.policy_id}:${row.profile_id}`);
  }

  const incomplete = new Set<string>();
  const ready: Ready[] = [];
  const gatedRows: VerdictRow[] = [];
  const jobs: Job[] = [];

  for (const policy of chunk) {
    for (const [signature, group] of groups) {
      const cached = cache.get(`${policy.id}:${signature}`);
      if (cached) {
        ready.push({ policy, verdict: cached, group });
        continue;
      }

      const gated = applyGate(policy, group.profile);
      if (gated !== null) {
        gatedRows.push({ ...gated, policy_id: policy.id, profile_signature: signature });
        ready.push({ policy, verdict: gated, group });
        continue;
      }

      if (group.profileText === "") continue;

      jobs.push({ policy, signature, group });
    }
  }

  if (gatedRows.length > 0) await deps.saveVerdicts(gatedRows);

  let next = 0;
  while (next < jobs.length && deps.elapsedMs() < AI_CUTOFF_MS) {
    const batch = jobs.slice(next, next + AI_CONCURRENCY);
    const granted = await deps.reserve(batch.length);
    const rows: VerdictRow[] = [];
    let unbilled = 0;

    await Promise.all(
      batch.slice(0, granted).map(async ({ policy, signature, group }) => {
        stats.aiCalled++;
        const { decided, usage, failed, billed } = await deps.judge(group.profileText, policy);
        stats.promptTokens += usage.promptTokens;
        stats.outputTokens += usage.outputTokens;
        if (!billed) unbilled++;
        if (failed) {
          stats.aiFailed++;
          incomplete.add(policy.id);
          return;
        }
        rows.push({ ...decided, policy_id: policy.id, profile_signature: signature });
        ready.push({ policy, verdict: decided, group });
      }),
    );

    if (rows.length > 0) await deps.saveVerdicts(rows);
    if (unbilled > 0) await deps.refund(unbilled);
    next += granted;
    if (granted < batch.length) break;
  }
  for (const job of jobs.slice(next)) incomplete.add(job.policy.id);

  for (const { policy, verdict, group } of ready) {
    const score = scoreOf(verdict);
    for (const recipient of group.recipients) {
      const pair = `${policy.id}:${recipient.id}`;
      if (score < recipient.telegram_notify_min_score || sent.has(pair)) continue;

      if (deps.elapsedMs() >= SEND_CUTOFF_MS || paused.has(recipient.id)) {
        incomplete.add(policy.id);
        continue;
      }

      const outcome = await deps.send(recipient, policy, verdict, score);
      if (outcome === "sent") {
        stats.sent++;
        sent.add(pair);
        await deps.recordSent(policy.id, recipient.id);
        continue;
      }

      stats.sendFailed++;
      if (outcome === "retry") {
        // Leave the rest for the next run too: sending on into a rate limit only makes it longer.
        incomplete.add(policy.id);
        paused.add(recipient.id);
      }
    }
  }

  stats.checked += await deps.markChecked(policyIds.filter((id) => !incomplete.has(id)));
}
