import { supabase } from "@/lib/supabase";
import type { JenisIzin } from "@/lib/types";
import { sendNotificationToUser } from "@/services/notification.service";
import {
  getCurrentIzinStatus,
  getIzinFullById,
  invalidateIzinCountsCache,
} from "./izin-queries";

export interface EditIzinInput {
  jenis_izin: JenisIzin;
  alasan: string;
  tujuan: string;
  tanggal_keluar: string;
  perkiraan_kembali: string;
}

export async function syncScheduledIzinStatuses(): Promise<void> {
  const now = new Date().toISOString();
  const { error } = await supabase
    .from("izin")
    .update({ status: "SEDANG_KELUAR", updated_at: now })
    .eq("status", "DISETUJUI")
    .lte("tanggal_keluar", now);

  if (error) {
    console.error("Gagal menyinkronkan status izin otomatis:", error.message);
  }
}

export async function approveIzin(
  id: number,
  actorId: number,
  nextStatus?: "DISETUJUI" | "SEDANG_KELUAR"
): Promise<{ error?: string }> {
  const now = new Date();
  const nowIso = now.toISOString();

  // Get izin target user before update
  const current = await getCurrentIzinStatus(id);
  if (!current) return { error: "Pengajuan tidak ditemukan." };
  if (current.status !== "MENUNGGU") return { error: "Pengajuan ini sudah diproses." };

  const targetStatus = nextStatus ?? (new Date(current.tanggal_keluar) <= now ? "SEDANG_KELUAR" : "DISETUJUI");

  const { error } = await supabase
    .from("izin")
    .update({
      status: targetStatus,
      approved_by: actorId,
      approved_at: nowIso,
      catatan_admin: null,
      updated_at: nowIso,
    })
    .eq("id", id)
    .eq("status", "MENUNGGU");

  if (error) return { error: `Gagal menyetujui: ${error.message}` };

  await supabase.from("izin_logs").insert({
    izin_id: id,
    actor_id: actorId,
    action: "SETUJUI",
    old_status: "MENUNGGU",
    new_status: targetStatus,
    catatan: null,
  });

  if (current?.user_id) {
    sendNotificationToUser(current.user_id, {
      title: "Izin Disetujui",
      body: "Pengajuan izin Abang/Kakak telah disetujui oleh petugas.",
      url: "/beranda",
    }).catch((err) => console.error("Gagal mengirim notifikasi persetujuan:", err));
  }

  invalidateIzinCountsCache().catch(() => {});
  return {};
}

export async function rejectIzin(
  id: number,
  actorId: number,
  catatan: string
): Promise<{ error?: string }> {
  const now = new Date().toISOString();

  // Get izin target user before update
  const current = await getCurrentIzinStatus(id);
  if (!current) return { error: "Pengajuan tidak ditemukan." };
  if (current.status !== "MENUNGGU") return { error: "Pengajuan ini sudah diproses." };

  const { error } = await supabase
    .from("izin")
    .update({
      status: "DITOLAK",
      approved_by: actorId,
      approved_at: now,
      catatan_admin: catatan,
      updated_at: now,
    })
    .eq("id", id)
    .eq("status", "MENUNGGU");

  if (error) return { error: `Gagal menolak: ${error.message}` };

  await supabase.from("izin_logs").insert({
    izin_id: id,
    actor_id: actorId,
    action: "TOLAK",
    old_status: "MENUNGGU",
    new_status: "DITOLAK",
    catatan,
  });

  if (current?.user_id) {
    sendNotificationToUser(current.user_id, {
      title: "Izin Ditolak",
      body: `Pengajuan izin Abang/Kakak ditolak. Catatan: ${catatan}`,
      url: "/beranda",
    }).catch((err) => console.error("Gagal mengirim notifikasi penolakan:", err));
  }

  invalidateIzinCountsCache().catch(() => {});
  return {};
}

export async function requestIzinRevision(
  id: number,
  actorId: number,
  catatan: string
): Promise<{ error?: string }> {
  const now = new Date().toISOString();
  const current = await getCurrentIzinStatus(id);
  if (!current) return { error: "Pengajuan tidak ditemukan." };

  const { error } = await supabase
    .from("izin")
    .update({
      status: "PERLU_REVISI",
      catatan_admin: catatan,
      updated_at: now,
    })
    .eq("id", id)
    .eq("status", "MENUNGGU");

  if (error) return { error: `Gagal meminta revisi: ${error.message}` };

  await supabase.from("izin_logs").insert({
    izin_id: id,
    actor_id: actorId,
    action: "MINTA_REVISI",
    old_status: "MENUNGGU",
    new_status: "PERLU_REVISI",
    catatan,
  });

  if (current.user_id) {
    sendNotificationToUser(current.user_id, {
      title: "Pengajuan Izin Perlu Direvisi",
      body: `Catatan dari petugas: ${catatan}`,
      url: "/beranda",
    }).catch((err) => console.error("Gagal mengirim notifikasi minta revisi:", err));
  }

  invalidateIzinCountsCache().catch(() => {});
  return {};
}

export async function markIzinReturnedByPengurus(
  id: number,
  adminId: number,
  adminName: string,
  alasan: string
): Promise<{ error?: string }> {
  const izin = await getIzinFullById(id);
  if (!izin) return { error: "Pengajuan tidak ditemukan." };
  if (izin.status !== "SEDANG_KELUAR" && izin.status !== "DISETUJUI") {
    return { error: "Izin ini belum berstatus sedang keluar, disetujui, atau sudah diselesaikan." };
  }

  const now = new Date();
  const batasKembali = new Date(izin.perkiraan_kembali);
  const lateMs = Math.max(0, now.getTime() - batasKembali.getTime());
  const lateMinutes = Math.ceil(lateMs / 60000);
  const returnStatus = lateMinutes > 0 ? "TERLAMBAT" : "TEPAT_WAKTU";
  const returnedAt = now.toISOString();

  const { error } = await supabase
    .from("izin")
    .update({
      status: "SUDAH_KEMBALI",
      returned_at: returnedAt,
      return_status: returnStatus,
      late_minutes: lateMinutes,
      updated_at: returnedAt,
    })
    .eq("id", id)
    .in("status", ["SEDANG_KELUAR", "DISETUJUI"]);

  if (error) return { error: `Gagal menandai kepulangan: ${error.message}` };

  const isTerlambat = returnStatus === "TERLAMBAT" && lateMinutes > 0;
  const statusCatatan = isTerlambat ? `Terlambat ${lateMinutes} menit.` : "Kembali tepat waktu.";

  await supabase.from("izin_logs").insert({
    izin_id: id,
    actor_id: adminId,
    action: "KEMBALI_MANUAL_PENGURUS",
    old_status: "SEDANG_KELUAR",
    new_status: "SUDAH_KEMBALI",
    catatan: `Ditandai kembali manual oleh Pengurus (${adminName}): "${alasan}". ${statusCatatan}`,
  });

  const statusText = isTerlambat ? `terlambat ${lateMinutes} menit` : "tepat waktu";
  sendNotificationToUser(izin.user_id, {
    title: isTerlambat ? "Kepulangan Ditandai Terlambat" : "Kepulangan Dikonfirmasi Petugas",
    body: `Petugas (${adminName}) menandai kepulangan Abang/Kakak (${statusText}). Alasan: ${alasan}`,
    url: "/beranda",
  }).catch((err) => console.error("Gagal mengirim notifikasi kepulangan manual ke santri:", err));

  invalidateIzinCountsCache().catch(() => {});
  return {};
}

export async function editIzinByPengurus(
  id: number,
  actorId: number,
  catatanPerubahan: string,
  input: EditIzinInput
): Promise<{ error?: string }> {
  const before = await getIzinFullById(id);
  if (!before) return { error: "Pengajuan tidak ditemukan." };
  if (before.status === "DIHAPUS") return { error: "Pengajuan ini sudah dihapus, tidak bisa diedit." };

  const now = new Date().toISOString();

  const { error } = await supabase
    .from("izin")
    .update({
      jenis_izin: input.jenis_izin,
      alasan: input.alasan,
      tujuan: input.tujuan,
      tanggal_keluar: input.tanggal_keluar,
      perkiraan_kembali: input.perkiraan_kembali,
      updated_at: now,
    })
    .eq("id", id)
    .neq("status", "DIHAPUS");

  if (error) return { error: `Gagal menyimpan perubahan: ${error.message}` };

  await supabase.from("izin_logs").insert({
    izin_id: id,
    actor_id: actorId,
    action: "EDIT_PENGURUS",
    old_status: before.status,
    new_status: before.status,
    catatan: catatanPerubahan,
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

  sendNotificationToUser(before.user_id, {
    title: "Data Pengajuan Izin Diperbarui Petugas",
    body: `Petugas memperbarui data pengajuan izin Abang/Kakak. Alasan: ${catatanPerubahan}`,
    url: "/beranda",
  }).catch((err) => console.error("Gagal mengirim notifikasi edit oleh pengurus:", err));

  invalidateIzinCountsCache().catch(() => {});
  return {};
}

export async function deleteIzinByPengurus(
  id: number,
  actorId: number,
  alasanHapus: string
): Promise<{ error?: string }> {
  const before = await getIzinFullById(id);
  if (!before) return { error: "Pengajuan tidak ditemukan." };
  if (before.status === "DIHAPUS") return { error: "Pengajuan ini sudah dihapus sebelumnya." };

  const now = new Date().toISOString();

  const { error } = await supabase
    .from("izin")
    .update({
      status: "DIHAPUS",
      catatan_admin: alasanHapus,
      deleted_by: actorId,
      deleted_at: now,
      updated_at: now,
    })
    .eq("id", id)
    .neq("status", "DIHAPUS");

  if (error) return { error: `Gagal menghapus pengajuan: ${error.message}` };

  await supabase.from("izin_logs").insert({
    izin_id: id,
    actor_id: actorId,
    action: "HAPUS_PENGURUS",
    old_status: before.status,
    new_status: "DIHAPUS",
    catatan: alasanHapus,
  });

  sendNotificationToUser(before.user_id, {
    title: "Pengajuan Izin Dihapus Petugas",
    body: `Petugas menghapus pengajuan izin Abang/Kakak. Alasan: ${alasanHapus}`,
    url: "/beranda",
  }).catch((err) => console.error("Gagal mengirim notifikasi hapus oleh pengurus:", err));

  invalidateIzinCountsCache().catch(() => {});
  return {};
}

export async function markIzinReminded(id: number): Promise<void> {
  const { error } = await supabase
    .from("izin")
    .update({ reminded_at: new Date().toISOString() })
    .eq("id", id);

  if (error) {
    console.error(`Gagal menandai reminded_at untuk izin #${id}:`, error.message);
  }
}

