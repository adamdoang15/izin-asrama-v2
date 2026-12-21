import { jakartaDateParts } from "@/lib/format";
import type { Database } from "@/types/database.types";

type AbsenSholatRow = Database["public"]["Tables"]["absen_sholat"]["Row"];

export type WaktuSholat = AbsenSholatRow["waktu_sholat"];
export type StatusAbsenSholat = AbsenSholatRow["status"];

export const WAKTU_SHOLAT = ["SUBUH", "DZUHUR", "ASHAR", "MAGHRIB", "ISYA"] as const;
export const STATUS_ABSEN_SHOLAT = ["SUDAH_SHOLAT", "SAKIT", "BERHALANGAN"] as const;

export const LABEL_WAKTU_SHOLAT: Record<WaktuSholat, string> = {
  SUBUH: "Subuh",
  DZUHUR: "Dzuhur",
  ASHAR: "Ashar",
  MAGHRIB: "Maghrib",
  ISYA: "Isya",
};

export const LABEL_STATUS_ABSEN: Record<StatusAbsenSholat, string> = {
  SUDAH_SHOLAT: "Sudah Sholat",
  SAKIT: "Sakit",
  BERHALANGAN: "Berhalangan",
};

/** Tanggal hari ini (YYYY-MM-DD) menurut WIB, apa pun timezone server. */
export function todayWibDate(): string {
  const { year, month, day } = jakartaDateParts();
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}
