"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { STATUS_ABSEN_SHOLAT, WAKTU_SHOLAT } from "@/lib/absen-sholat";
import { simpanAbsenHariIni } from "@/services/absen-sholat.service";
import { checkUnresolvedIzin } from "@/services/izin-rules";

const statusSchema = z.enum(STATUS_ABSEN_SHOLAT).nullable();
const simpanSchema = z.object({
  SUBUH: statusSchema,
  DZUHUR: statusSchema,
  ASHAR: statusSchema,
  MAGHRIB: statusSchema,
  ISYA: statusSchema,
});

export type SimpanAbsenState = { error?: string; success?: boolean };

export async function simpanAbsenSholatAction(input: {
  statuses: Record<(typeof WAKTU_SHOLAT)[number], string | null>;
}): Promise<SimpanAbsenState> {
  try {
    const session = await auth();
    if (!session?.user || session.user.role !== "SANTRI") {
      return { error: "Sesi tidak valid. Silakan masuk kembali." };
    }

    const parsed = simpanSchema.safeParse(input?.statuses);
    if (!parsed.success) return { error: "Data absen tidak valid." };

    const izin = await checkUnresolvedIzin(Number(session.user.id));
    if (izin.error) return { error: izin.error };
    if (!izin.hasUnresolved) {
      return {
        error: "Absen sholat hanya dapat diisi oleh gelara yang sudah memiliki pengajuan izin aktif.",
      };
    }

    // Tanggal sengaja tidak diambil dari input klien: server selalu memaksa hari ini WIB.
    const result = await simpanAbsenHariIni(Number(session.user.id), parsed.data);
    if (result.error) return { error: result.error };

    revalidatePath("/absen-sholat");
    return { success: true };
  } catch (err) {
    console.error("[simpanAbsenSholatAction]", err);
    return { error: "Terjadi kesalahan saat menyimpan absen sholat." };
  }
}
