"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { closedLabel } from "@/lib/policies/deadline";
import type { PolicyListRow } from "@/lib/policies/query";
import { requestVerdicts } from "@/lib/verdict/request";
import { scoreOf } from "@/lib/verdict/score";
import type { DecidedVerdict } from "@/lib/verdict/validate";

import { PolicyCard, QuietCard, type Phase } from "./PolicyCard";

// Policies are ranked by score, 5 to 1. These two have no score.
const UNJUDGED = 2.5;
const CLOSED = 0;

const GROUPS = [
  { title: "바로 신청할 수 있습니다", ranks: [5] },
  { title: "이것만 확인하면 됩니다", ranks: [4, 3] },
  { title: "아직 판정하지 못했습니다", ranks: [UNJUDGED] },
  { title: "참고하세요", ranks: [2, 1] },
  { title: "마감된 공고", ranks: [CLOSED] },
];

type VerdictMap = Record<string, DecidedVerdict>;

let carried: { signature: string | null | undefined; map: VerdictMap } = {
  signature: undefined,
  map: {},
};

export function PolicyList({
  rows,
  initialVerdicts,
  signature,
  scrappedIds,
  title,
}: {
  rows: PolicyListRow[];
  initialVerdicts: VerdictMap;
  // null until the visitor has saved at least one condition: there is nothing to judge with.
  signature: string | null;
  scrappedIds: string[];
  // Stands above the open policies when there is nothing to judge with.
  title: React.ReactNode;
}) {
  const known = () =>
    signature === carried.signature ? { ...carried.map, ...initialVerdicts } : initialVerdicts;

  const [verdicts, setVerdicts] = useState<VerdictMap>(known);
  // null while the first verdicts arrive: groups are only formed once, so no card moves while it is read.
  const [groupBasis, setGroupBasis] = useState<VerdictMap | null>(() => {
    const map = known();
    return rows.every((r) => map[r.id] || closedLabel(r) !== null) ? map : null;
  });
  const [judging, setJudging] = useState(false);
  const [failedIds, setFailedIds] = useState<string[]>([]);
  const [note, setNote] = useState<string | null>(null);

  useEffect(() => {
    if (signature !== carried.signature) carried = { signature, map: {} };
    carried.map = { ...carried.map, ...initialVerdicts };
  }, [signature, initialVerdicts]);

  const groups = useMemo(() => {
    const rank = (r: PolicyListRow) => {
      if (closedLabel(r) !== null) return CLOSED;
      const v = groupBasis?.[r.id];
      return v ? scoreOf(v) : UNJUDGED;
    };
    const ordered = [...rows].sort((a, b) => rank(b) - rank(a));
    return GROUPS.map((g) => ({ ...g, rows: ordered.filter((r) => g.ranks.includes(rank(r))) })).filter(
      (g) => g.rows.length > 0,
    );
  }, [rows, groupBasis]);

  const pendingIds = useMemo(
    () => rows.filter((r) => !verdicts[r.id] && closedLabel(r) === null).map((r) => r.id),
    [rows, verdicts],
  );

  const judge = useCallback(async (ids: string[], controller: AbortController) => {
    setJudging(true);
    setNote(null);
    setFailedIds([]);

    try {
      const result = await requestVerdicts(ids, controller.signal, (id, verdict) => {
        carried.map[id] = verdict;
        setVerdicts((prev) => ({ ...prev, [id]: verdict }));
      });
      setFailedIds(result.failedIds);
      setNote(result.note);
      setGroupBasis({ ...carried.map });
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

  const firstRun = signature !== null && groupBasis === null;
  const phaseOf = (ranks: number[]): Phase =>
    !ranks.includes(UNJUDGED) ? "settled" : signature === null ? "plain" : firstRun || judging ? "judging" : "unjudged";

  return (
    <>
      <p className="sr-only" aria-live="polite">
        {signature === null || (groupBasis === null && !judging)
          ? ""
          : judging
            ? "판정 중…"
            : (note ?? groups.map((g) => `${g.title} ${g.rows.length}건`).join(", "))}
      </p>

      {groups.map((g) => {
        const phase = phaseOf(g.ranks);
        const quiet = g.ranks.includes(1) || g.ranks.includes(CLOSED);

        return (
          <section key={g.title} className="mt-7 md:mt-9 [section+&]:mt-8 md:[section+&]:mt-12">
            {phase === "plain" ? (
              title
            ) : (
              <div className="mb-3 flex flex-wrap items-center justify-between gap-x-6 gap-y-2 px-2 md:mb-4 md:px-0">
                <h2 className={quiet ? "text-section" : "text-title"}>
                  {firstRun && phase === "judging" ? "내 조건과 맞춰 보고 있습니다" : g.title}{" "}
                  <span className={`tabular-nums ${quiet ? "text-faint" : "text-accent-ink"}`}>
                    {firstRun && phase === "judging"
                      ? `${g.rows.length - pendingIds.length}/${g.rows.length}`
                      : g.rows.length}
                  </span>
                </h2>
                {!firstRun && !quiet && phase !== "settled" && (judging || failedIds.length > 0) ? (
                  <button type="button" onClick={retry} disabled={judging} className="btn btn-primary">
                    {judging ? "판정 중…" : `${failedIds.length}건 다시 판정`}
                  </button>
                ) : null}
                {phase === "unjudged" && note ? <p className="text-body text-muted w-full">{note}</p> : null}
              </div>
            )}

            <ul
              className={
                quiet
                  ? "grid grid-cols-[repeat(auto-fit,minmax(min(400px,100%),1fr))] gap-x-10 gap-y-4 px-2 md:gap-y-6 md:px-0"
                  : `bg-divider grid gap-px overflow-hidden rounded-lg ${
                      g.ranks.includes(4)
                        ? ""
                        : "grid-cols-[repeat(auto-fit,minmax(min(400px,100%),1fr))] *:last:odd:col-span-full"
                    }`
              }
            >
              {g.rows.map((p) => (
                <li key={p.id}>
                  {quiet ? (
                    <QuietCard
                      policy={p}
                      verdict={verdicts[p.id] ?? null}
                      scrapped={scrappedIds.includes(p.id)}
                    />
                  ) : (
                    <PolicyCard
                      policy={p}
                      verdict={signature === null ? null : (verdicts[p.id] ?? null)}
                      phase={phase}
                      failed={failedIds.includes(p.id)}
                      scrapped={scrappedIds.includes(p.id)}
                    />
                  )}
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </>
  );
}
