import { BackToList } from "@/components/BackToList";
import { PasswordResetForm } from "@/components/PasswordResetForm";
import { createClient } from "@/lib/supabase/server";
import { sessionUser } from "@/lib/supabase/session";

export const dynamic = "force-dynamic";

const MESSAGES: Record<string, string> = {
  link_expired: "링크가 만료되었거나 이미 사용되었습니다. 메일을 다시 요청해 주세요.",
  other_browser: "메일을 요청한 브라우저에서 링크를 열어야 합니다. 이 브라우저에서 다시 요청해 주세요.",
};

// The link in the mail signs the visitor in, so being signed in is what allows a new password.
export default async function ResetPasswordPage({ searchParams }: PageProps<"/reset-password">) {
  const message = MESSAGES[String((await searchParams).error)];
  const user = await sessionUser(await createClient());
  const isMember = user !== null && !user.isAnonymous;

  return (
    <main className="max-w-read mx-auto w-full px-4 py-8">
      <BackToList className="btn btn-ghost px-0">← 목록으로</BackToList>
      <div className="mx-auto mt-6 w-full max-w-[360px]">
        <h1 className="text-title">비밀번호 재설정</h1>
        {message ? <p className="text-small mt-2">{message}</p> : null}
        <PasswordResetForm isMember={isMember} />
      </div>
    </main>
  );
}
