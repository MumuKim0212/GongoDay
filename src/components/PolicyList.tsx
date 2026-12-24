"use client";

import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { closedLabel } from "@/lib/policies/deadline";
import type { PolicyListRow } from "@/lib/policies/query";
import { parseView } from "@/lib/policies/view";
import { requestVerdicts } from "@/lib/verdict/request";
import { scoreOf, type Score } from "@/lib/verdict/score";
import type { DecidedVerdict } from "@/lib/verdict/validate";

import { PolicyCard } from "./PolicyCard";
import { PolicyTile } from "./PolicyTile";

const UNJUDGED_RANK = 3.5;

type VerdictMap = Record<string, DecidedVerdict>;

let carried: { signature: string | null | undefined; map: VerdictMap } = {
  signature: undefined,
  map: {},
};

export function PolicyList({
  rows,
  initialVerdicts,
  signature,
  isMember,
}: {
  rows: PolicyListRow[];
  initialVerdicts: VerdictMap;
  // null until the visitor has saved at least one condition: there is nothing to judge with.
  signature: string | null;
  isMember: boolean;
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

  // verdicts also carries what other pages have judged, so count this page's rows only.
  const summary = useMemo(
    () => summarize(rows.filter((r) => closedLabel(r) === null).flatMap((r) => verdicts[r.id] ?? [])),
    [rows, verdicts],
  );

  const pendingIds = useMemo(
    () => rows.filter((r) => !verdicts[r.id] && closedLabel(r) === null).map((r) => r.id),
    [rows, verdicts],
  );

  const judge = useCallback(async (ids: string[], controller: AbortController) => {
    setJudging(true);
    setNote(null);
    setFailedIds([]);

    const arrived: VerdictMap = {};
    try {
      const result = await requestVerdicts(ids, controller.signal, (id, verdict) => {
        arrived[id] = verdict;
        carried.map[id] = verdict;
        setVerdicts((prev) => ({ ...prev, [id]: verdict }));
      });
      setFailedIds(result.failedIds);
      setNote(result.note);
      setSortBasis((prev) => ({ ...prev, ...arrived }));
      setJudging(false);
    } catch {
      // Aborted: this list is no longer on screen.
    }
  }, []);

  const firedFor = useRef<string | null | undefined>(undefined);
  const inFlight = useRef<AbortController | null>(null);

  useEffect(() => {
    if (signature === null || pendingIds.length === 0) return;
    if (firedFor.current === signature) return;

    firedFor.current = signature;
    const controller = new AbortController();
    inFlight.current = controller;
    void judge(pendingIds, controller);
  }, [signature, pendingIds, judge]);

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
        {signature === null ? (
          <p className="text-small text-muted">
            오른쪽 위{" "}
            <strong className="text-[var(--ink)]">{isMember ? "내 조건 입력하기" : "로그인"}</strong>
            {isMember ? "로" : " 후"} 조건을 넣으면 이 목록을 판정할 수 있습니다.
          </p>
        ) : (
          <>
            {failedIds.length > 0 && !judging ? (
              <button type="button" onClick={retry} className="btn btn-primary">
                {failedIds.length}건 다시 판정
              </button>
            ) : null}

            <p className="text-micro text-muted" aria-live="polite">
              {judging ? "판정 중…" : (note ?? summary)}
            </p>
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

function summarize(verdicts: DecidedVerdict[]): string {
  const counts = new Map<Score, number>();
  for (const v of verdicts) {
    const s = scoreOf(v);
    counts.set(s, (counts.get(s) ?? 0) + 1);
  }
  return ([5, 4, 3, 2, 1] as Score[])
    .filter((s) => counts.has(s))
    .map((s) => `${s}점 ${counts.get(s)}`)
    .join(" · ");
}
