import { confirmEmail } from "@/app/login/actions";

export const dynamic = "force-dynamic";

// The link in a mail only opens this page. Mail scanners follow links, and a token works just once,
// so using it up takes a click.
export default async function ConfirmPage({ searchParams }: PageProps<"/auth/confirm">) {
  const { token_hash, type } = await searchParams;
  const recovery = type === "recovery";

  return (
    <main className="max-w-read mx-auto w-full px-4 py-16 text-center">
      <h1 className="text-title">{recovery ? "비밀번호 재설정" : "이메일 확인"}</h1>
      <p className="text-small text-muted mt-2">
        {recovery ? "아래 버튼을 누르면 새 비밀번호를 정할 수 있습니다." : "아래 버튼을 누르면 가입이 끝납니다."}
      </p>
      <form action={confirmEmail} className="mt-5">
        <input type="hidden" name="token_hash" value={typeof token_hash === "string" ? token_hash : ""} />
        <input type="hidden" name="type" value={recovery ? "recovery" : "email"} />
        <button type="submit" className="btn btn-primary">
          {recovery ? "재설정 계속하기" : "이메일 확인 끝내기"}
        </button>
      </form>
    </main>
  );
}
