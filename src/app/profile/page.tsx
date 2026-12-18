import { redirect } from "next/navigation";

import { signOut } from "@/app/profile/actions";
import { BackToList } from "@/components/BackToList";
import { ProfileForm, type ProfileValues } from "@/components/ProfileForm";
import { TelegramLinkSection } from "@/components/TelegramLinkSection";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

const PROFILE_COLUMNS =
  "birth_year, gender, region_sido, region_sigungu, income_bracket, situations, household, business_status, interests, telegram_chat_id, telegram_notify_min_score";

export default async function ProfilePage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (user === null || user.is_anonymous) {
    redirect("/login?redirect=/profile");
  }

  const { data: profile, error } = user
    ? await supabase.from("profiles").select(PROFILE_COLUMNS).eq("id", user.id).maybeSingle()
    : { data: null, error: null };

  return (
    <main className="max-w-read mx-auto w-full px-4 py-8">
      <BackToList className="btn btn-ghost px-0">← 목록으로</BackToList>

      <header className="mt-3 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-title">내 조건</h1>
          <p className="text-body mt-2">
            <strong>모두 선택 사항입니다.</strong> 채울수록 정확해지고, 생년과 사는 곳만으로도 동작합니다.
          </p>
          <p className="text-small text-muted mt-1">
            비워둔 항목은 조건으로 보지 않습니다 — 그 항목 때문에 정책이 걸러지는 일은 없습니다.
          </p>
        </div>

        {user && !user.is_anonymous ? (
          <form action={signOut}>
            <button type="submit" className="btn btn-ghost">
              로그아웃
            </button>
          </form>
        ) : null}
      </header>

      {!user ? (
        <Notice
          title="지금은 조건을 저장할 수 없습니다"
          body="세션을 만들지 못했습니다. 새로고침한 뒤 다시 시도해 주세요. 목록은 조건 없이도 볼 수 있습니다."
        />
      ) : error ? (
        <Notice
          title="저장된 조건을 불러오지 못했습니다"
          body="지금 저장하면 기존 값이 덮어써질 수 있어 폼을 열지 않았습니다. 잠시 후 새로고침해 주세요."
        />
      ) : (
        <>
          <ProfileForm initial={(profile as ProfileValues | null) ?? null} />
          <TelegramLinkSection
            isAnonymous={!user || Boolean(user.is_anonymous)}
            telegramChatId={(profile as TelegramFields | null)?.telegram_chat_id ?? null}
            notifyMinScore={(profile as TelegramFields | null)?.telegram_notify_min_score ?? null}
          />
        </>
      )}
    </main>
  );
}

type TelegramFields = { telegram_chat_id: string | null; telegram_notify_min_score: number | null };

function Notice({ title, body }: { title: string; body: string }) {
  return (
    <div className="py-8">
      <p className="text-sub">{title}</p>
      <p className="text-small text-muted mt-1">{body}</p>
    </div>
  );
}
