"use client";

import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import type { PolicyListRow } from "@/lib/policies/query";
import { parseView } from "@/lib/policies/view";
import { scoreOf, type Score } from "@/lib/verdict/score";
import type { DecidedVerdict } from "@/lib/verdict/validate";

import { PolicyCard } from "./PolicyCard";
import { PolicyTile } from "./PolicyTile";

const CLIENT_TIMEOUT_MS = 45_000;

const UNJUDGED_RANK = 3.5;

type VerdictMap = Record<string, DecidedVerdict>;

type StreamLine =
  | { t: "v"; id: string; v: DecidedVerdict; failed?: boolean }
  | { t: "limit"; count: number; checked: boolean }
  | { t: "done" };

const FAILED_PLACEHOLDER: DecidedVerdict = {
  verdict: "unclear",
  decided_by: "ai",
  reason: "서버 오류로 적합도 판정에 실패했습니다.",
  quote: null,
  quote_verified: false,
  blockers: [],
  checks: [],
};

let carried: { signature: string | null | undefined; map: VerdictMap } = {
  signature: undefined,
  map: {},
};

export function PolicyList({
  rows,
  initialVerdicts,
  signature,
  hasSession,
  hasProfile,
}: {
  rows: PolicyListRow[];
  initialVerdicts: VerdictMap;
  signature: string | null;
  hasSession: boolean;
  hasProfile: boolean;
}) {
  const view = parseView(useSearchParams().get("view"));

  const known = () =>
    signature === carried.signature ? { ...carried.map, ...initialVerdicts } : initialVerdicts;

  const [verdicts, setVerdicts] = useState<VerdictMap>(known);
  const [sortBasis, setSortBasis] = useState<VerdictMap>(known);
  const [judging, setJudging] = useState(false);
  const [failedIds, setFailedIds] = useState<string[]>([]);
  const [note, setNote] = useState<string | null>(null);

  useEffect(() => {
    if (signature !== carried.signature) carried = { signature, map: {} };
    carried.map = { ...carried.map, ...initialVerdicts };
  }, [signature, initialVerdicts]);

  const ordered = useMemo(() => {
    const rank = (id: string) => {
      const v = sortBasis[id];
      return v ? 5 - scoreOf(v) : UNJUDGED_RANK;
    };
    return [...rows].sort((a, b) => rank(a.id) - rank(b.id));
  }, [rows, sortBasis]);

  const summary = useMemo(() => summarize(verdicts), [verdicts]);

  const pendingIds = useMemo(
    () => rows.filter((r) => !verdicts[r.id]).map((r) => r.id),
    [rows, verdicts],
  );

  const judge = useCallback(async (ids: string[], controller: AbortController) => {
    setJudging(true);
    setNote(null);
    setFailedIds([]);

    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, CLIENT_TIMEOUT_MS);
    const leftPage = () => controller.signal.aborted && !timedOut;

    const arrived: VerdictMap = {};
    const failed: string[] = [];

    try {
      const res = await fetch("/api/verdicts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ policyIds: ids }),
        signal: controller.signal,
      });

      if (!res.ok || !res.body) {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        setNote(body.error ?? "판정하지 못했습니다. 잠시 후 다시 시도해 주세요.");
        return;
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";

      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";

        for (const text of lines) {
          if (text === "") continue;
          const msg = JSON.parse(text) as StreamLine;

          if (msg.t === "done") continue;
          if (msg.t === "limit") {
            setNote(
              msg.checked
                ? `오늘 AI 판정 한도에 걸려 ${msg.count}건은 판정하지 못했습니다. 한도는 자정에 초기화됩니다.`
                : `판정 한도를 확인하지 못해 ${msg.count}건은 판정하지 못했습니다. 잠시 후 다시 시도해 주세요.`,
            );
            continue;
          }

          arrived[msg.id] = msg.v;
          if (msg.failed) failed.push(msg.id);
          else carried.map[msg.id] = msg.v;

          setVerdicts((prev) => ({ ...prev, [msg.id]: msg.v }));
        }
      }
    } catch {
      if (leftPage()) return;

      const missing = ids.filter((id) => !arrived[id]);
      if (missing.length > 0) {
        setVerdicts((prev) => {
          const filled = { ...prev };
          for (const id of missing) filled[id] ??= FAILED_PLACEHOLDER;
          return filled;
        });
        failed.push(...missing);
        setNote("판정이 오래 걸려 끝내지 못했습니다. 다시 시도해 주세요.");
      }
    } finally {
      clearTimeout(timer);
      if (!leftPage()) {
        setFailedIds(failed);
        setSortBasis((prev) => ({ ...prev, ...arrived }));
        setJudging(false);
      }
    }
  }, []);

  const firedFor = useRef<string | null | undefined>(undefined);
  const inFlight = useRef<AbortController | null>(null);

  useEffect(() => {
    if (!hasProfile || !hasSession) return;
    if (pendingIds.length === 0) return;
    if (firedFor.current === signature) return;

    firedFor.current = signature;
    const controller = new AbortController();
    inFlight.current = controller;
    void judge(pendingIds, controller);
  }, [signature, pendingIds, hasProfile, hasSession, judge]);

  useEffect(
    () => () => {
      inFlight.current?.abort();
      firedFor.current = undefined;
    },
    [],
  );

  const retry = () => {
    const controller = new AbortController();
    inFlight.current = controller;
    void judge(failedIds, controller);
  };

  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        {!hasProfile ? (
          <p className="text-small text-muted">
            오른쪽 위 <strong className="text-[var(--ink)]">내 조건 입력하기</strong>로 조건을 넣으면
            이 목록을 판정할 수 있습니다.
          </p>
        ) : (
          <>
            {failedIds.length > 0 && !judging ? (
              <button type="button" onClick={retry} className="btn btn-primary">
                {failedIds.length}건 다시 판정
              </button>
            ) : null}

            {!hasSession ? (
              <span className="text-micro text-muted">
                세션을 만들지 못해 판정을 쓸 수 없습니다. 목록은 그대로 보입니다.
              </span>
            ) : (
              <p className="text-micro text-muted" aria-live="polite">
                {judging ? "판정 중…" : (note ?? summary)}
              </p>
            )}
          </>
        )}
      </div>

      <div
        className={
          view === "tile" ? "mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3" : "mt-4 grid gap-3"
        }
      >
        {ordered.map((p) => {
          const props = {
            policy: p,
            verdict: verdicts[p.id] ?? null,
            judging: judging && !verdicts[p.id],
            failed: failedIds.includes(p.id),
          };
          return view === "tile" ? (
            <PolicyTile key={p.id} {...props} />
          ) : (
            <PolicyCard key={p.id} {...props} />
          );
        })}
      </div>
    </>
  );
}

function summarize(verdicts: VerdictMap): string {
  const counts = new Map<Score, number>();
  for (const v of Object.values(verdicts)) {
    const s = scoreOf(v);
    counts.set(s, (counts.get(s) ?? 0) + 1);
  }
  return ([5, 4, 3, 2, 1] as Score[])
    .filter((s) => counts.has(s))
    .map((s) => `${s}점 ${counts.get(s)}`)
    .join(" · ");
}
