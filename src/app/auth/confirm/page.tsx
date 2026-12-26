import { confirmEmail } from "@/app/login/actions";
import { BandPage } from "@/components/BandPage";
import { HeroTarget } from "@/components/marks";
import { SiteHeader } from "@/components/SiteHeader";

export const dynamic = "force-dynamic";

// The link in a mail only opens this page. Mail scanners follow links, and a token works just once,
// so using it up takes a click.
export default async function ConfirmPage({ searchParams }: PageProps<"/auth/confirm">) {
  const { token_hash, type } = await searchParams;
  const recovery = type === "recovery";

  return (
    <BandPage
      header={<SiteHeader />}
      title={recovery ? "비밀번호 재설정" : "이메일 확인"}
      lead={
        <>
          <p className="text-band-muted mt-3 text-[18px] text-balance">
            {recovery ? "아래 버튼을 누르면 새 비밀번호를 정할 수 있습니다." : "아래 버튼을 누르면 가입이 끝납니다."}
          </p>
          <form action={confirmEmail} className="mt-6 md:mt-8">
            <input type="hidden" name="token_hash" value={typeof token_hash === "string" ? token_hash : ""} />
            <input type="hidden" name="type" value={recovery ? "recovery" : "email"} />
            <button type="submit" className="btn btn-pencil btn-xl px-6 text-[18px]">
              {recovery ? "재설정 계속하기" : "이메일 확인 끝내기"}
            </button>
          </form>
        </>
      }
      side={<HeroTarget className="-mb-26 h-auto w-90 self-end max-lg:hidden" />}
    />
  );
}
