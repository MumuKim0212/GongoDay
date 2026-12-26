"use client";

import { useRouter } from "next/navigation";

import { startTelegramLink } from "@/app/profile/actions";

export function TelegramLinkButton() {
  const router = useRouter();

  async function connect() {
    const result = await startTelegramLink();
    if ("url" in result) {
      window.open(result.url, "_blank", "noopener,noreferrer");
    } else {
      router.push(result.redirect);
    }
  }

  return (
    <button type="button" onClick={connect} className="btn btn-secondary">
      텔레그램으로 연결
    </button>
  );
}
