"use server";

import { auth } from "@/lib/auth";
import { clearTrackRecordCache } from "@/services/track-record.service";
import { revalidatePath } from "next/cache";

export async function refreshTrackRecordAction(): Promise<{ success: boolean; error?: string }> {
  const session = await auth();
  if (session?.user?.role !== "PENGURUS") {
    return { success: false, error: "Unauthorized" };
  }

  await clearTrackRecordCache();
  revalidatePath("/track-record");
  return { success: true };
}

