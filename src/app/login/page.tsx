import { BandPage } from "@/components/BandPage";
import { HeroTarget } from "@/components/marks";
import { PasswordLoginForm } from "@/components/PasswordLoginForm";
import { SiteHeader } from "@/components/SiteHeader";
import { safeRedirectPath } from "@/lib/redirect";

export const dynamic = "force-dynamic";

const MESSAGES: Record<string, string> = {
  link_expired:
    "링크가 만료되었거나 이미 사용되었습니다. 로그인해 주세요. 이메일 확인이 아직이면 메일을 다시 보내 드립니다.",
  other_browser: "이메일 확인은 끝났습니다. 로그인해 주세요.",
};

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const { redirect, error } = await searchParams;
  const redirectTo = safeRedirectPath(redirect, "/profile");
  const message = MESSAGES[String(error)];

  return (
    <BandPage
      header={<SiteHeader />}
      title="로그인하면 내 조건을 저장할 수 있습니다"
      lead={
        <p className={`mt-3 text-[18px] text-balance ${message ? "font-bold" : "text-band-muted"}`}>
          {message ?? "사는 곳과 태어난 해를 넣으면 공고마다 신청할 수 있는지 알려 드립니다."}
        </p>
      }
      side={<HeroTarget className="-mb-26 h-auto w-90 self-end max-lg:hidden" />}
    >
      <PasswordLoginForm redirectTo={redirectTo} />
    </BandPage>
  );
}
