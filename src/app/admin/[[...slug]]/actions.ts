"use server";

import { revalidatePath } from "next/cache";

import { isAdminAllowed } from "@/lib/admin/access";
import { log } from "@/lib/log";
import { setAiEnabled } from "@/lib/settings";
import { isSourceName, runSync, syncRejected, type SyncResult } from "@/lib/sync/run";

export async function syncAction(slug: string[] | undefined, source: string): Promise<SyncResult> {
  if (!isAdminAllowed(slug)) {
    log.warn("sync.rejected", { reason: "forbidden", trigger: "admin", source });
    return syncRejected(source, "권한이 없습니다.");
  }
  if (!isSourceName(source)) {
    log.warn("sync.rejected", { reason: "bad_source", trigger: "admin", source });
    return syncRejected(source, "source는 youth 또는 gov24");
  }

  return runSync(source, "admin");
}

export async function setAiEnabledAction(
  slug: string[] | undefined,
  value: boolean,
): Promise<{ error: string | null }> {
  if (!isAdminAllowed(slug)) {
    log.warn("settings.rejected", { reason: "forbidden", trigger: "admin" });
    return { error: "권한이 없습니다." };
  }

  const result = await setAiEnabled(value);
  if (!result.error) {
    revalidatePath("/admin", "layout");
  }
  return result;
}
