"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { syncAction } from "@/app/admin/[[...slug]]/actions";

export function SyncButton({ slug }: { slug: string[] | undefined }) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);

  async function run(source: "youth" | "gov24") {
    setBusy(source);
    setMsg(null);
    try {
      const r = await syncAction(slug, source);
      if (r.error) {
        setMsg(`갱신 실패: ${r.error}`);
      } else if (r.done) {
        setMsg(`${r.upserted}건 갱신 완료`);
      } else {
        setMsg(`${r.upserted}건 저장 · ${r.totalPages - r.lastCompleted}페이지 남음 (다시 누르세요)`);
      }
      router.refresh();
    } catch {
      setMsg("갱신 실패: 네트워크 오류");
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      {(["youth", "gov24"] as const).map((s) => (
        <button
          key={s}
          type="button"
          onClick={() => run(s)}
          disabled={busy !== null}
          className="btn btn-secondary"
        >
          {busy === s ? "갱신 중…" : `${s === "youth" ? "온통청년" : "정부24"} 갱신`}
        </button>
      ))}
      {msg ? <span className="text-micro text-muted">{msg}</span> : null}
    </div>
  );
}
