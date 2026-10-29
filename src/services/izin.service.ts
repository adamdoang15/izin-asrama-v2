import { supabase } from "@/lib/supabase";
import { redis } from "@/lib/ratelimit";
import { formatTanggal, jakartaDateParts, jakartaDayRange } from "@/lib/format";
import type { IzinRowWithUserJoin, StatusIzin, JenisIzin } from "@/lib/types";
import { sendNotificationToPengurus, sendNotificationToUser } from "@/services/notification.service";
import { getDailyActivityData } from "@/services/daily-activity.service";
import { syncBlacklistStatus } from "@/services/user.service";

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

export async function getRiwayatIzinSantri(userId: number): Promise<IzinRowWithUserJoin[]> {
  const { data, error } = await supabase
    .from("izin")
    .select("*, approved_by_user:users!izin_approved_by_fkey(name)")
    .eq("user_id", userId)
    .neq("status", "DIHAPUS")
    .order("created_at", { ascending: false })
    .limit(50);

  if (error) {
    console.error("Gagal mengambil riwayat izin gelara:", error.message);
    return [];
  }
  return (data ?? []) as unknown as IzinRowWithUserJoin[];
}

export async function getIzinCounts(): Promise<Record<string, number>> {
  const { data, error } = await supabase
    .from("izin")
    .select("status", { count: "exact", head: false });

  const counts = { MENUNGGU: 0, PERLU_REVISI: 0, DISETUJUI: 0, SEDANG_KELUAR: 0, SUDAH_KEMBALI: 0, DITOLAK: 0 } as Record<string, number>;
  if (error) {
    console.error("Gagal mengambil statistik izin:", error.message);
    return counts;
  }

  for (const row of data ?? []) {
    if (row.status in counts) counts[row.status]++;
  }
  return counts;
}

/**
 * Menghitung jumlah izin per status untuk dashboard pengurus.
 *
 * - MENUNGGU, PERLU_REVISI, SUDAH_KEMBALI, DITOLAK
 *   → dihitung dari pengajuan yang **dibuat hari ini** (filter created_at).
 * - DISETUJUI
 *   → dihitung dari pengajuan berstatus DISETUJUI yang **jadwal keluarnya hari ini**
 *     (filter tanggal_keluar) — bukan yang disetujui/dibuat hari ini.
 * - SEDANG_KELUAR
 *   → dihitung dari **semua** baris berstatus SEDANG_KELUAR, tanpa filter
 *     tanggal, karena maknanya adalah "siapa yang sedang di luar sekarang"
 *     dan bisa saja izinnya dibuat sebelum hari ini.
 *
 * Gunakan helper jakartaDayRange() untuk menghasilkan dayStart & dayEnd.
 */
export async function getIzinCountsHariIni(
  dayStart: string,
  dayEnd: string
): Promise<Record<string, number>> {
  const todayDateStr = dayStart.slice(0, 10);
  const cacheKey = `cache:beranda:counts:${todayDateStr}`;

  if (redis) {
    try {
      const cached = await redis.get<Record<string, number>>(cacheKey);
      if (cached && typeof cached === "object") return cached;
    } catch (err) {
      console.warn("[Redis] getIzinCountsHariIni cache get failed:", err);
    }
  }

  const counts = { MENUNGGU: 0, PERLU_REVISI: 0, DISETUJUI: 0, SEDANG_KELUAR: 0, SUDAH_KEMBALI: 0, DITOLAK: 0 } as Record<string, number>;

  // Query 1: MENUNGGU, PERLU_REVISI, SUDAH_KEMBALI, DITOLAK → dibuat hari ini
  const { data: todayData, error: todayError } = await supabase
    .from("izin")
    .select("status", { count: "exact", head: false })
    .gte("created_at", dayStart)
    .lt("created_at", dayEnd);

  if (todayError) {
    console.error("Gagal mengambil statistik izin hari ini:", todayError.message);
  } else {
    const skipStatuses = new Set(["SEDANG_KELUAR", "DISETUJUI", "SUDAH_KEMBALI"]);
    for (const row of todayData ?? []) {
      if (row.status in counts && !skipStatuses.has(row.status)) {
        counts[row.status]++;
      }
    }
  }

  // Query 2: DISETUJUI → tanggal_keluar hari ini ("yang keluar hari ini")
  const { count: disetujui, error: dError } = await supabase
    .from("izin")
    .select("*", { count: "exact", head: true })
    .eq("status", "DISETUJUI")
    .gte("tanggal_keluar", dayStart)
    .lt("tanggal_keluar", dayEnd);

  if (dError) {
    console.error("Gagal mengambil jumlah disetujui hari ini:", dError.message);
  } else {
    counts.DISETUJUI = disetujui ?? 0;
  }

  // Query 3: SEDANG_KELUAR → real-time, tanpa filter tanggal
  const { count: sedangKeluar, error: skError } = await supabase
    .from("izin")
    .select("*", { count: "exact", head: true })
    .eq("status", "SEDANG_KELUAR");

  if (skError) {
    console.error("Gagal mengambil jumlah sedang keluar:", skError.message);
  } else {
    counts.SEDANG_KELUAR = sedangKeluar ?? 0;
  }

  // Query 4: SUDAH_KEMBALI → kembali hari ini
  const { count: sudahKembali, error: rError } = await supabase
    .from("izin")
    .select("*", { count: "exact", head: true })
    .eq("status", "SUDAH_KEMBALI")
    .gte("returned_at", dayStart)
    .lt("returned_at", dayEnd);

  if (rError) {
    console.error("Gagal mengambil jumlah sudah kembali hari ini:", rError.message);
  } else {
    counts.SUDAH_KEMBALI = sudahKembali ?? 0;
  }

  if (redis) {
    redis.set(cacheKey, counts, { ex: 60 }).catch(() => { });
  }

  return counts;
}

export async function invalidateIzinCountsCache(): Promise<void> {
  if (redis) {
    try {
      const { start } = jakartaDayRange();
      const todayDateStr = start.slice(0, 10);
      await redis.del(`cache:beranda:counts:${todayDateStr}`);
    } catch (err) {
      console.warn("[Redis] invalidateIzinCountsCache failed:", err);
    }
  }
}

export async function getIzinMenungguPersetujuan(): Promise<IzinRowWithUserJoin[]> {
  const { data, error } = await supabase
    .from("izin")
    .select("*, users!izin_user_id_fkey(name, kamar), approved_by_user:users!izin_approved_by_fkey(name)")
    .eq("status", "MENUNGGU")
    .order("created_at", { ascending: true })
    .limit(50);

  if (error) {
    console.error("Gagal mengambil pengajuan yang menunggu persetujuan:", error.message);
    return [];
  }
  return (data ?? []) as unknown as IzinRowWithUserJoin[];
}

export async function getIzinKeluarHariIni(dayStart: string, dayEnd: string): Promise<IzinRowWithUserJoin[]> {
  const { data, error } = await supabase
    .from("izin")
    .select("*, users!izin_user_id_fkey(name, kamar), approved_by_user:users!izin_approved_by_fkey(name)")
    .lt("tanggal_keluar", dayEnd)
    .gt("perkiraan_kembali", dayStart)
    .in("status", ["DISETUJUI", "SEDANG_KELUAR"]);

  if (error) {
    console.error("Gagal mengambil izin hari ini:", error.message);
    return [];
  }
  return (data ?? []) as unknown as IzinRowWithUserJoin[];
}

export async function fetchPagedIzin(
  page: number,
  pageSize: number,
  status?: StatusIzin,
  q?: string
): Promise<{ data: IzinRowWithUserJoin[]; count: number }> {
  let query = supabase
    .from("izin")
    .select("*, users!izin_user_id_fkey(name, kamar), approved_by_user:users!izin_approved_by_fkey(name)", { count: "exact" })
    .order("created_at", { ascending: false })
    .range((page - 1) * pageSize, page * pageSize - 1);

  if (status) {
    query = query.eq("status", status);
  } else {
    query = query.neq("status", "DIHAPUS");
  }
  if (q) {
    const { data: users } = await supabase.from("users").select("id").ilike("name", `%${q}%`).eq("role", "SANTRI");
    const userIds = (users ?? []).map((u) => u.id);
    query = query.in("user_id", userIds.length ? userIds : [-1]);
  }

  const { data, count, error } = await query;
  if (error) {
    console.error("Gagal mengambil paged izin:", error.message);
    return { data: [], count: 0 };
  }

  return {
    data: (data ?? []) as unknown as IzinRowWithUserJoin[],
    count: count ?? 0,
  };
}

export interface IzinExportFilter {
  startDateISO?: string;
  endDateISO?: string;
  status?: StatusIzin;
  jenisIzin?: JenisIzin;
}

export async function fetchIzinForExport(
  filter: IzinExportFilter
): Promise<IzinRowWithUserJoin[]> {
  let query = supabase
    .from("izin")
    .select("*, users!izin_user_id_fkey(name, kamar), approved_by_user:users!izin_approved_by_fkey(name)")
    .order("tanggal_keluar", { ascending: false });

  if (filter.startDateISO) query = query.gte("tanggal_keluar", filter.startDateISO);
  if (filter.endDateISO) query = query.lt("tanggal_keluar", filter.endDateISO);
  if (filter.status) query = query.eq("status", filter.status);
  if (filter.jenisIzin) query = query.eq("jenis_izin", filter.jenisIzin);

  const { data, error } = await query;
  if (error) {
    console.error("Gagal mengambil data izin untuk ekspor:", error.message);
    return [];
  }
  return (data ?? []) as unknown as IzinRowWithUserJoin[];
}

export async function checkActiveIzinConflict(
  userId: number,
  tanggalKeluarISO: string,
  perkiraanKembaliISO: string,
  excludeId?: number
): Promise<{ hasConflict: boolean; error?: string }> {
  let query = supabase
    .from("izin")
    .select("id, tanggal_keluar, perkiraan_kembali, status")
    .eq("user_id", userId)
    .in("status", ["MENUNGGU", "DISETUJUI", "SEDANG_KELUAR"])
    .lt("tanggal_keluar", perkiraanKembaliISO)
    .gt("perkiraan_kembali", tanggalKeluarISO);

  if (excludeId !== undefined) {
    query = query.neq("id", excludeId);
  }

  const { data: activeRequests, error } = await query;

  if (error) {
    return { hasConflict: false, error: `Gagal memeriksa jadwal izin: ${error.message}` };
  }

  return { hasConflict: (activeRequests ?? []).length > 0 };
}

export async function checkBannedSunday(userId: number, tanggal_keluar: string): Promise<{ error?: string }> {
  const { year: outYear, month: outMonth, day: outDayDate } = jakartaDateParts(tanggal_keluar);
  const outDayOfWeek = new Date(Date.UTC(outYear, outMonth - 1, outDayDate)).getDay(); // 0 = Minggu

  if (outDayOfWeek === 0) {
    const startOfPrevMonth = new Date(Date.UTC(outYear, outMonth - 2, 1) - (7 * 60 * 60 * 1000)).toISOString();
    const endOfMonth = new Date(Date.UTC(outYear, outMonth, 1) - (7 * 60 * 60 * 1000)).toISOString();

    const { data: lates, error: latesError } = await supabase
      .from("izin")
      .select("returned_at")
      .eq("user_id", userId)
      .eq("return_status", "TERLAMBAT")
      .gte("returned_at", startOfPrevMonth)
      .lt("returned_at", endOfMonth)
      .order("returned_at", { ascending: true });

    if (!latesError && lates && lates.length > 0) {
      const latesByMonth: Record<string, { returned_at: string }[]> = {};
      for (const late of lates) {
        if (!late.returned_at) continue;
        const { year, month } = jakartaDateParts(late.returned_at);
        const key = `${year}-${month}`;
        if (!latesByMonth[key]) latesByMonth[key] = [];
        latesByMonth[key].push({ returned_at: late.returned_at });
      }

      const bannedSundays: string[] = [];
      for (const key in latesByMonth) {
        const monthlyLates = latesByMonth[key];
        for (let i = 2; i < monthlyLates.length; i += 3) {
          const lateDateStr = monthlyLates[i].returned_at;
          const { year: lateY, month: lateM, day: lateD } = jakartaDateParts(lateDateStr);
          const lateDateObj = new Date(Date.UTC(lateY, lateM - 1, lateD));
          const lateDayOfWeek = lateDateObj.getDay();

          const daysUntilSunday = lateDayOfWeek === 0 ? 7 : 7 - lateDayOfWeek;
          const bannedSundayObj = new Date(lateDateObj.getTime() + (daysUntilSunday * 86400000));

          const bannedSundayStr = `${bannedSundayObj.getUTCFullYear()}-${String(bannedSundayObj.getUTCMonth() + 1).padStart(2, '0')}-${String(bannedSundayObj.getUTCDate()).padStart(2, '0')}`;
          bannedSundays.push(bannedSundayStr);
        }
      }

      const outDateStr = `${outYear}-${String(outMonth).padStart(2, '0')}-${String(outDayDate).padStart(2, '0')}`;
      if (bannedSundays.includes(outDateStr)) {
        return { error: `Pengajuan ditolak: Anda tidak dapat mengajukan izin untuk hari Minggu ini karena akumulasi keterlambatan Anda mencapai kelipatan 3 kali pada minggu tersebut.` };
      }
    }
  }
  return {};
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

  // Validasi konflik jadwal aktif
  const conflict = await checkActiveIzinConflict(userId, tanggal_keluar, perkiraan_kembali);
  if (conflict.error) return { error: conflict.error };
  if (conflict.hasConflict) {
    return { error: "Kamu masih memiliki pengajuan/izin aktif pada rentang waktu tersebut." };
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
    return { error: `Anda sedang diblacklist${untilText} dan tidak dapat mengajukan izin keluar${reasonText}.` };
  }

  const bannedSundayCheck = await checkBannedSunday(userId, tanggal_keluar);
  if (bannedSundayCheck.error) {
    return { error: bannedSundayCheck.error };
  }

  // Cek blacklist otomatis akhir pekan (Sabtu/Minggu) jika pelanggaran > 10%
  const outDate = new Date(tanggal_keluar);
  const outDay = outDate.getDay(); // 0 = Minggu, 6 = Sabtu

  if (outDay === 0 || outDay === 6) {
    try {
      if (user?.name) {
        const activityData = await getDailyActivityData();
        const gelara = activityData.gelaraSummaries.find(g => g.namaGelara === user.name);

        if (gelara && gelara.totalTercatatMingguan > 0) {
          const persenPelanggaran = (gelara.jumlahAMingguan / gelara.totalTercatatMingguan) * 100;
          if (persenPelanggaran > 10) {
            return {
              error: `Pengajuan ditolak: Anda tidak dapat mengajukan izin untuk hari Sabtu/Minggu karena tingkat pelanggaran (Alfa) Anda minggu ini mencapai ${persenPelanggaran.toFixed(1)}% (Maksimal 10%).`
            };
          }
        }
      }
    } catch (err) {
      console.error("Error checking daily activity for weekend permission:", err);
    }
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

  invalidateIzinCountsCache().catch(() => { });
  return {};
}

export async function getCurrentIzinStatus(id: number) {
  const { data, error } = await supabase
    .from("izin")
    .select("id, user_id, status, tanggal_keluar, perkiraan_kembali")
    .eq("id", id)
    .maybeSingle();

  if (error || !data) return null;
  return data;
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
      body: "Pengajuan izin Anda telah disetujui oleh petugas.",
      url: "/beranda",
    }).catch((err) => console.error("Gagal mengirim notifikasi persetujuan:", err));
  }

  invalidateIzinCountsCache().catch(() => { });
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
      body: `Pengajuan izin Anda ditolak. Catatan: ${catatan}`,
      url: "/beranda",
    }).catch((err) => console.error("Gagal mengirim notifikasi penolakan:", err));
  }

  invalidateIzinCountsCache().catch(() => { });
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
    .eq("status", "MENUNGGU"); // jaga-jaga race condition, sama seperti approveIzin/rejectIzin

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

  invalidateIzinCountsCache().catch(() => { });
  return {};
}

export interface SubmitRevisionInput {
  jenis_izin: JenisIzin;
  alasan: string;
  tujuan: string;
  tanggal_keluar: string;      // ISO string
  perkiraan_kembali: string;   // ISO string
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
  if (before.user_id !== userId) return { error: "Anda tidak memiliki akses ke pengajuan ini." };
  if (before.status !== "PERLU_REVISI") return { error: "Pengajuan ini tidak sedang menunggu revisi Anda." };

  const conflict = await checkActiveIzinConflict(userId, input.tanggal_keluar, input.perkiraan_kembali, id);
  if (conflict.error) return { error: conflict.error };
  if (conflict.hasConflict) {
    return { error: "Jadwal baru ini bentrok dengan pengajuan/izin aktif Anda yang lain." };
  }

  // Validasi status blacklist
  await syncBlacklistStatus();
  const { data: user, error: userError } = await supabase
    .from("users")
    .select("is_blacklisted, blacklist_reason, blacklist_until")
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
    return { error: `Anda sedang diblacklist${untilText} dan tidak dapat mengajukan atau merevisi izin${reasonText}.` };
  }

  const bannedSundayCheck = await checkBannedSunday(userId, input.tanggal_keluar);
  if (bannedSundayCheck.error) {
    return { error: bannedSundayCheck.error };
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
    .eq("status", "PERLU_REVISI"); // jaga-jaga race condition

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

  invalidateIzinCountsCache().catch(() => { });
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
    old_status: "SEDANG_KELUAR", // simplified, usually it's SEDANG_KELUAR or DISETUJUI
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

  invalidateIzinCountsCache().catch(() => { });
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
    body: `Petugas (${adminName}) menandai kepulangan Anda (${statusText}). Alasan: ${alasan}`,
    url: "/beranda",
  }).catch((err) => console.error("Gagal mengirim notifikasi kepulangan manual ke santri:", err));

  invalidateIzinCountsCache().catch(() => { });
  return {};
}

export async function getIzinFullById(id: number) {
  const { data, error } = await supabase
    .from("izin")
    .select("id, user_id, status, jenis_izin, alasan, tujuan, tanggal_keluar, perkiraan_kembali")
    .eq("id", id)
    .maybeSingle();

  if (error || !data) return null;
  return data;
}

export interface EditIzinInput {
  jenis_izin: JenisIzin;
  alasan: string;
  tujuan: string;
  tanggal_keluar: string;
  perkiraan_kembali: string;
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
    .neq("status", "DIHAPUS"); // jaga-jaga race condition, sama seperti pola approveIzin

  if (error) return { error: `Gagal menyimpan perubahan: ${error.message}` };

  await supabase.from("izin_logs").insert({
    izin_id: id,
    actor_id: actorId,
    action: "EDIT_PENGURUS",
    old_status: before.status,
    new_status: before.status, // status tidak berubah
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
    body: `Petugas memperbarui data pengajuan izin Anda. Alasan: ${catatanPerubahan}`,
    url: "/beranda",
  }).catch((err) => console.error("Gagal mengirim notifikasi edit oleh pengurus:", err));

  invalidateIzinCountsCache().catch(() => { });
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
    .neq("status", "DIHAPUS"); // jaga-jaga race condition (klik dobel / dua tab)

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
    body: `Petugas menghapus pengajuan izin Anda. Alasan: ${alasanHapus}`,
    url: "/beranda",
  }).catch((err) => console.error("Gagal mengirim notifikasi hapus oleh pengurus:", err));

  invalidateIzinCountsCache().catch(() => { });
  return {};
}

/**
 * Cari izin yang perkiraan_kembali-nya jatuh dalam window [now, now+10 menit],
 * masih SEDANG_KELUAR, dan belum pernah menerima notifikasi reminder.
 * "Belum menerima notifikasi" ditandai dari kolom `reminded_at IS NULL`.
 */
export async function getIzinMendekatiTenggat(): Promise<
  { id: number; user_id: number; tujuan: string; perkiraan_kembali: string }[]
> {
  const now = new Date();
  const windowEnd = new Date(now.getTime() + 10 * 60 * 1000); // +10 menit

  const { data, error } = await supabase
    .from("izin")
    .select("id, user_id, tujuan, perkiraan_kembali")
    .eq("status", "SEDANG_KELUAR")
    .is("reminded_at", null)
    .gte("perkiraan_kembali", now.toISOString())
    .lte("perkiraan_kembali", windowEnd.toISOString());

  if (error) {
    console.error("Gagal mengambil izin mendekati tenggat:", error.message);
    return [];
  }

  return data ?? [];
}

/**
 * Tandai izin sudah diingatkan supaya tidak dikirim ulang.
 */
export async function markIzinReminded(id: number): Promise<void> {
  const { error } = await supabase
    .from("izin")
    .update({ reminded_at: new Date().toISOString() })
    .eq("id", id);

  if (error) {
    console.error(`Gagal menandai reminded_at untuk izin #${id}:`, error.message);
  }
}
