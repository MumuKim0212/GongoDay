"use client";

import { useActionState } from "react";

import { setNotifyMinScore, unlinkTelegram, type SaveState } from "@/app/profile/actions";
import { TelegramLinkButton } from "@/components/TelegramLinkButton";
import { submitWith } from "@/lib/form";

import { FieldRow } from "./Row";

export function TelegramLinkSection({
  telegramChatId,
  notifyMinScore,
}: {
  telegramChatId: string | null;
  notifyMinScore: number | null;
}) {
  return (
    <div className="card mt-4 px-5 md:px-8">
      <FieldRow
        legend="텔레그램 알림"
        hint={
          telegramChatId === null
            ? "연결하면 내 조건에 맞는 새 공고가 올라올 때 텔레그램으로 알려드립니다."
            : null
        }
      >
        {telegramChatId === null ? (
          <TelegramLinkButton />
        ) : (
          <>
            <p className="text-small text-muted mb-3">연결되었습니다.</p>
            <MinScoreForm notifyMinScore={notifyMinScore} />
            <UnlinkForm />
          </>
        )}
      </FieldRow>
    </div>
  );
}

function MinScoreForm({ notifyMinScore }: { notifyMinScore: number | null }) {
  const [state, formAction, pending] = useActionState<SaveState, FormData>(setNotifyMinScore, null);

  return (
    <form
      action={formAction}
      onSubmit={submitWith(formAction)}
      className="flex flex-wrap items-center gap-2"
    >
      <label className="text-sub" htmlFor="min_score">
        알림 받을 공고
      </label>
      <select
        id="min_score"
        name="min_score"
        defaultValue={notifyMinScore ?? ""}
        className="input md:w-auto"
      >
        <option value="">알림 끔</option>
        <option value="5">신청 가능한 공고만</option>
        <option value="4">확인할 것이 1개인 공고까지</option>
        <option value="3">확인할 것이 2개 이상인 공고까지</option>
        <option value="2">조건 미기재·판정 보류 공고까지</option>
        <option value="1">조건이 맞지 않는 공고까지 모두</option>
      </select>
      <button type="submit" disabled={pending} className="btn btn-primary">
        {pending ? "저장 중…" : "저장"}
      </button>
      <span aria-live="polite" className={`text-small ${state?.ok === false ? "text-danger" : "text-muted"}`}>
        {state?.message ?? ""}
      </span>
    </form>
  );
}

function UnlinkForm() {
  const [state, formAction, pending] = useActionState<SaveState, FormData>(unlinkTelegram, null);

  return (
    <form action={formAction} className="mt-3 flex flex-wrap items-center gap-2">
      <button type="submit" disabled={pending} className="btn btn-secondary">
        {pending ? "해제 중…" : "연동 해제"}
      </button>
      <span aria-live="polite" className={`text-small ${state?.ok === false ? "text-danger" : "text-muted"}`}>
        {state?.message ?? ""}
      </span>
    </form>
  );
}
