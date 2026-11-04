import { supabase } from "@/lib/supabase";
import { formatTanggal, jakartaDateParts } from "@/lib/format";
import type { JenisIzin } from "@/lib/types";
import { sendNotificationToPengurus } from "@/services/notification.service";
import { syncBlacklistStatus } from "@/services/user.service";
import {
  checkActiveIzinConflict,
  checkBannedSunday,
  checkWeekendAlphaLimit,
  checkUnresolvedIzin,
  checkAdvanceNoticeLimit,
} from "./izin-rules";
import {
  getCurrentIzinStatus,
  invalidateIzinCountsCache,
} from "./izin-queries";
import { syncScheduledIzinStatuses } from "./izin-admin.service";

export interface SubmitRevisionInput {
  jenis_izin: JenisIzin;
  alasan: string;
  tujuan: string;
  tanggal_keluar: string;      // ISO string
  perkiraan_kembali: string;   // ISO string
}

export async function createIzin(
  userId: number,
  jenis_izin: JenisIzin,
  alasan: string,
  tujuan: string,
  tanggal_keluar: string,
  perkiraan_kembali: string,
  deviceInfo?: { userAgent?: string; deviceModel?: string; latitude?: number; longitude?: number }
): Promise<{ error?: string }> {
  // Sync status jadwal aktif dan blacklist
  await Promise.all([syncScheduledIzinStatuses(), syncBlacklistStatus()]);

  // Validasi tidak ada izin berjalan atau yang memerlukan revisi
  const unresolved = await checkUnresolvedIzin(userId);
  if (unresolved.error) return { error: unresolved.error };
  if (unresolved.hasUnresolved) {
    if (unresolved.status === "PERLU_REVISI") {
      return {
        error: "Pengajuan izin Abang/Kakak sebelumnya memerlukan perbaikan. Silakan periksa catatan petugas dan kirim revisi pada riwayat pengajuan terlebih dahulu.",
      };
    }
    if (unresolved.status === "MENUNGGU") {
      return {
        error: "Pengajuan izin Abang/Kakak sebelumnya masih menunggu persetujuan dari petugas.",
      };
    }
    return {
      error: "Abang/Kakak masih memiliki izin aktif yang sedang berjalan. Selesaikan izin tersebut terlebih dahulu sebelum mengajukan yang baru.",
    };
  }

  // Validasi batas pengajuan maksimal H-2
  const advanceCheck = checkAdvanceNoticeLimit(tanggal_keluar);
  if (advanceCheck.error) {
    return { error: advanceCheck.error };
  }

  // Check blacklist status
  const { data: user, error: userError } = await supabase
    .from("users")
    .select("is_blacklisted, blacklist_reason, blacklist_until, name")
    .eq("id", userId)
    .single();

  if (userError) {
    return { error: `Gagal mengonfirmasi status pengguna: ${userError.message}` };
  }

  const { year, month, day } = jakartaDateParts();
  const todayStr = `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  const isCurrentlyBlacklisted =
    Boolean(user?.is_blacklisted) &&
    (!user?.blacklist_until || user.blacklist_until >= todayStr);

  if (isCurrentlyBlacklisted) {
    const reasonText = user?.blacklist_reason ? ` (Alasan: ${user.blacklist_reason})` : "";
    const untilText = user?.blacklist_until ? ` sampai ${formatTanggal(user.blacklist_until)}` : "";
    return { error: `Abang/Kakak sedang diblacklist${untilText} dan tidak dapat mengajukan izin keluar${reasonText}.` };
  }

  const bannedSundayCheck = await checkBannedSunday(userId, tanggal_keluar);
  if (bannedSundayCheck.error) {
    return { error: bannedSundayCheck.error };
  }

  const weekendCheck = await checkWeekendAlphaLimit(user?.name, tanggal_keluar, perkiraan_kembali);
  if (weekendCheck.error) {
    return { error: weekendCheck.error };
  }

  const { data: inserted, error } = await supabase
    .from("izin")
    .insert({
      user_id: userId,
      jenis_izin,
      alasan,
      tujuan,
      tanggal_keluar,
      perkiraan_kembali,
    })
    .select("id")
    .single();

  if (error || !inserted) {
    return { error: `Gagal menyimpan pengajuan: ${error?.message}` };
  }

  const deviceSummary = deviceInfo?.userAgent
    ? /android/i.test(deviceInfo.userAgent)
      ? "Android"
      : /iphone/i.test(deviceInfo.userAgent)
        ? "iPhone"
        : /windows/i.test(deviceInfo.userAgent)
          ? "Windows PC"
          : /macintosh|mac os/i.test(deviceInfo.userAgent)
            ? "Mac"
            : "Browser"
    : "Perangkat tidak diketahui";

  const rawModel = deviceInfo?.deviceModel?.trim();
  const deviceLabel = rawModel
    ? /iphone/i.test(deviceSummary) && !/iphone/i.test(rawModel)
      ? `${rawModel} (iPhone)`
      : /android/i.test(deviceSummary) && !/android/i.test(rawModel)
        ? `${rawModel} (Android)`
        : rawModel
    : deviceSummary;

  const logCatatan =
    deviceInfo?.latitude && deviceInfo?.longitude
      ? `Diajukan via ${deviceLabel} [Lokasi GPS: ${deviceInfo.latitude.toFixed(6)}, ${deviceInfo.longitude.toFixed(6)}]`
      : `Diajukan via ${deviceLabel}`;

  await supabase.from("izin_logs").insert({
    izin_id: inserted.id,
    actor_id: userId,
    action: "AJUKAN",
    new_status: "MENUNGGU",
    catatan: logCatatan,
  });

  // Trigger push notification to all Pengurus
  const namaSantri = user?.name || "Gelara";
  await sendNotificationToPengurus({
    title: "Pengajuan Izin Baru",
    body: `Ada pengajuan izin baru dari ${namaSantri} (${jenis_izin}) untuk alasan: ${alasan}`,
    url: "/beranda",
  }).catch((err) => console.error("Gagal mengirim notifikasi pengajuan:", err));

  invalidateIzinCountsCache().catch(() => {});
  return {};
}

export async function submitIzinRevision(
  id: number,
  userId: number,
  santriName: string,
  input: SubmitRevisionInput
): Promise<{ error?: string }> {
  const now = new Date().toISOString();

  // Ambil data lama untuk snapshot log & validasi kepemilikan/status
  const { data: before, error: beforeError } = await supabase
    .from("izin")
    .select("id, user_id, status, jenis_izin, alasan, tujuan, tanggal_keluar, perkiraan_kembali")
    .eq("id", id)
    .maybeSingle();

  if (beforeError || !before) return { error: "Pengajuan tidak ditemukan." };
  if (before.user_id !== userId) return { error: "Abang/Kakak tidak memiliki akses ke pengajuan ini." };
  if (before.status !== "PERLU_REVISI") return { error: "Pengajuan ini tidak sedang menunggu revisi Abang/Kakak." };

  const conflict = await checkActiveIzinConflict(userId, input.tanggal_keluar, input.perkiraan_kembali, id);
  if (conflict.error) return { error: conflict.error };
  if (conflict.hasConflict) {
    return { error: "Jadwal baru ini bentrok dengan pengajuan/izin aktif Abang/Kakak yang lain." };
  }

  // Validasi status blacklist
  await syncBlacklistStatus();
  const { data: user, error: userError } = await supabase
    .from("users")
    .select("name, is_blacklisted, blacklist_reason, blacklist_until")
    .eq("id", userId)
    .single();

  if (userError) return { error: `Gagal mengonfirmasi status pengguna: ${userError.message}` };

  const { year, month, day } = jakartaDateParts();
  const todayStr = `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  const isCurrentlyBlacklisted =
    Boolean(user?.is_blacklisted) &&
    (!user?.blacklist_until || user.blacklist_until >= todayStr);

  if (isCurrentlyBlacklisted) {
    const reasonText = user?.blacklist_reason ? ` (Alasan: ${user.blacklist_reason})` : "";
    const untilText = user?.blacklist_until ? ` sampai ${formatTanggal(user.blacklist_until)}` : "";
    return { error: `Abang/Kakak sedang diblacklist${untilText} dan tidak dapat mengajukan atau merevisi izin${reasonText}.` };
  }

  const advanceCheck = checkAdvanceNoticeLimit(input.tanggal_keluar);
  if (advanceCheck.error) {
    return { error: advanceCheck.error };
  }

  const bannedSundayCheck = await checkBannedSunday(userId, input.tanggal_keluar);
  if (bannedSundayCheck.error) {
    return { error: bannedSundayCheck.error };
  }

  const weekendCheck = await checkWeekendAlphaLimit(user?.name, input.tanggal_keluar, input.perkiraan_kembali);
  if (weekendCheck.error) {
    return { error: weekendCheck.error };
  }

  const { error } = await supabase
    .from("izin")
    .update({
      jenis_izin: input.jenis_izin,
      alasan: input.alasan,
      tujuan: input.tujuan,
      tanggal_keluar: input.tanggal_keluar,
      perkiraan_kembali: input.perkiraan_kembali,
      status: "MENUNGGU",
      catatan_admin: null,
      updated_at: now,
    })
    .eq("id", id)
    .eq("user_id", userId)
    .eq("status", "PERLU_REVISI");

  if (error) return { error: `Gagal mengirim ulang revisi: ${error.message}` };

  await supabase.from("izin_logs").insert({
    izin_id: id,
    actor_id: userId,
    action: "KIRIM_REVISI",
    old_status: "PERLU_REVISI",
    new_status: "MENUNGGU",
    catatan: null,
    data_sebelum: {
      jenis_izin: before.jenis_izin,
      alasan: before.alasan,
      tujuan: before.tujuan,
      tanggal_keluar: before.tanggal_keluar,
      perkiraan_kembali: before.perkiraan_kembali,
    },
    data_sesudah: {
      jenis_izin: input.jenis_izin,
      alasan: input.alasan,
      tujuan: input.tujuan,
      tanggal_keluar: input.tanggal_keluar,
      perkiraan_kembali: input.perkiraan_kembali,
    },
  });

  await sendNotificationToPengurus({
    title: "Revisi Pengajuan Izin Dikirim",
    body: `${santriName} telah mengirim ulang pengajuan yang direvisi, mohon ditinjau.`,
    url: "/beranda",
  }).catch((err) => console.error("Gagal mengirim notifikasi kirim revisi:", err));

  invalidateIzinCountsCache().catch(() => {});
  return {};
}

export async function logGagalValidasiLokasi(
  izinId: number,
  userId: number,
  alasan: string,
  locationInfo: { latitude: number; longitude: number; distance: number; accuracy?: number }
): Promise<void> {
  const accText = locationInfo.accuracy !== undefined ? `, Akurasi: ±${Math.round(locationInfo.accuracy)}m` : "";
  const distText = ` [Lokasi GPS: ${locationInfo.latitude.toFixed(6)}, ${locationInfo.longitude.toFixed(6)} (Jarak: ${locationInfo.distance}m${accText})]`;

  const { error } = await supabase.from("izin_logs").insert({
    izin_id: izinId,
    actor_id: userId,
    action: "GAGAL_VALIDASI_LOKASI",
    old_status: "SEDANG_KELUAR",
    new_status: "SEDANG_KELUAR",
    catatan: `${alasan}${distText}`,
  });

  if (error) {
    console.error("Gagal mencatat log kegagalan validasi lokasi:", error.message);
  }
}

export async function markIzinReturned(
  id: number,
  userId: number,
  returnedAt?: string,
  returnStatus?: "TEPAT_WAKTU" | "TERLAMBAT",
  lateMinutes?: number,
  santriName?: string,
  locationInfo?: { latitude: number; longitude: number; distance: number; accuracy?: number }
): Promise<{ error?: string }> {
  const now = new Date();
  const finalReturnedAt = returnedAt || now.toISOString();

  let finalLateMinutes = lateMinutes;
  let finalReturnStatus = returnStatus;

  // Single source of truth kalkulasi keterlambatan jika belum disediakan
  if (finalLateMinutes === undefined || finalReturnStatus === undefined) {
    const current = await getCurrentIzinStatus(id);
    if (!current) return { error: "Pengajuan tidak ditemukan." };
    const batasKembali = new Date(current.perkiraan_kembali);
    const lateMs = Math.max(0, now.getTime() - batasKembali.getTime());
    finalLateMinutes = Math.ceil(lateMs / 60000);
    finalReturnStatus = finalLateMinutes > 0 ? "TERLAMBAT" : "TEPAT_WAKTU";
  }

  const { error } = await supabase
    .from("izin")
    .update({
      status: "SUDAH_KEMBALI",
      returned_at: finalReturnedAt,
      return_status: finalReturnStatus,
      late_minutes: finalLateMinutes,
      updated_at: finalReturnedAt,
    })
    .eq("id", id)
    .eq("user_id", userId)
    .in("status", ["SEDANG_KELUAR", "DISETUJUI"]);

  if (error) return { error: `Gagal mencatat kepulangan: ${error.message}` };

  const isTerlambat = finalReturnStatus === "TERLAMBAT" && (finalLateMinutes ?? 0) > 0;
  const statusCatatan = isTerlambat ? `Terlambat ${finalLateMinutes} menit.` : "Kembali tepat waktu.";
  const accText = locationInfo?.accuracy !== undefined ? `, Akurasi: ±${Math.round(locationInfo.accuracy)}m` : "";
  const locationCatatan = locationInfo
    ? ` [Lokasi GPS: ${locationInfo.latitude.toFixed(6)}, ${locationInfo.longitude.toFixed(6)} (Jarak: ${locationInfo.distance}m${accText})]`
    : "";

  await supabase.from("izin_logs").insert({
    izin_id: id,
    actor_id: userId,
    action: "KEMBALI",
    old_status: "SEDANG_KELUAR",
    new_status: "SUDAH_KEMBALI",
    catatan: `${statusCatatan}${locationCatatan}`,
  });

  // Trigger push notification to all Pengurus
  const statusText = isTerlambat
    ? `terlambat ${finalLateMinutes} menit`
    : "tepat waktu";
  const notifTitle = isTerlambat
    ? "Gelara Kembali Terlambat"
    : "Gelara Sudah Kembali";

  await sendNotificationToPengurus({
    title: notifTitle,
    body: `${santriName || "Gelara"} telah kembali ke asrama (${statusText}).`,
    url: "/beranda",
  }).catch((err) => console.error("Gagal mengirim notifikasi kepulangan:", err));

  invalidateIzinCountsCache().catch(() => {});
  return {};
}

