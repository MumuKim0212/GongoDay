import { BandPage } from "@/components/BandPage";
import { HeroTarget } from "@/components/marks";
import { PasswordResetForm } from "@/components/PasswordResetForm";
import { SiteHeader } from "@/components/SiteHeader";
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
    <BandPage
      header={<SiteHeader />}
      title="비밀번호 재설정"
      lead={message ? <p className="mt-3 text-[18px] font-bold text-balance">{message}</p> : null}
      side={<HeroTarget className="-mb-26 h-auto w-90 self-end max-lg:hidden" />}
    >
      <PasswordResetForm isMember={isMember} />
    </BandPage>
  );
}
