import { BackToList } from "@/components/BackToList";
import { PasswordLoginForm } from "@/components/PasswordLoginForm";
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
    <main className="max-w-read mx-auto w-full px-4 py-8">
      <BackToList className="btn btn-ghost px-0">← 목록으로</BackToList>

      {message ? <p className="text-small mt-3 text-center">{message}</p> : null}

      <PasswordLoginForm redirectTo={redirectTo} />
    </main>
  );
}
