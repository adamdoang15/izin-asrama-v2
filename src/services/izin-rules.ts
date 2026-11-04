import { supabase } from "@/lib/supabase";
import type { StatusIzin } from "@/lib/types";
import { jakartaDateParts } from "@/lib/format";
import { getDailyActivityData } from "@/services/daily-activity.service";

/**
 * Memeriksa apakah ada jadwal izin aktif santri yang bentrok pada rentang waktu yang diajukan.
 */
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

/**
 * Memeriksa apakah santri memiliki izin yang belum selesai (MENUNGGU, PERLU_REVISI, DISETUJUI, SEDANG_KELUAR).
 */
export async function checkUnresolvedIzin(
  userId: number
): Promise<{ hasUnresolved: boolean; status?: StatusIzin; error?: string }> {
  const { data, error } = await supabase
    .from("izin")
    .select("id, status")
    .eq("user_id", userId)
    .in("status", ["MENUNGGU", "PERLU_REVISI", "DISETUJUI", "SEDANG_KELUAR"])
    .order("created_at", { ascending: false })
    .limit(1);

  if (error) {
    return { hasUnresolved: false, error: `Gagal memeriksa status izin: ${error.message}` };
  }

  const row = data?.[0];
  return { hasUnresolved: Boolean(row), status: row?.status as StatusIzin | undefined };
}

/**
 * Memeriksa apakah tanggal keluar diajukan maksimal H-2 dari hari ini (WIB).
 */
export function checkAdvanceNoticeLimit(tanggal_keluar: string): { error?: string } {
  const { year: curY, month: curM, day: curD } = jakartaDateParts();
  const { year: outY, month: outM, day: outD } = jakartaDateParts(tanggal_keluar);

  const todayUtcMs = Date.UTC(curY, curM - 1, curD);
  const outUtcMs = Date.UTC(outY, outM - 1, outD);

  const diffDays = Math.round((outUtcMs - todayUtcMs) / 86400000);

  if (diffDays > 2) {
    return {
      error: "Pengajuan izin paling cepat dapat diajukan H-2 sebelum waktu keluar.",
    };
  }

  return {};
}

/**
 * Memeriksa aturan penolakan izin hari Minggu jika akumulasi keterlambatan mencapai kelipatan 3 kali.
 */
export async function checkBannedSunday(
  userId: number,
  tanggal_keluar: string
): Promise<{ error?: string }> {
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
        return {
          error: "Pengajuan ditolak: Abang/Kakak tidak dapat mengajukan izin untuk hari Minggu ini karena akumulasi keterlambatan Abang/Kakak mencapai kelipatan 3 kali pada minggu tersebut.",
        };
      }
    }
  }
  return {};
}

/**
 * Memeriksa batasan persentase pelanggaran (Alfa) harian <= 10% untuk pengajuan izin akhir pekan (Sabtu/Minggu).
 */
export async function checkWeekendAlphaLimit(
  userName: string | undefined,
  tanggal_keluar: string,
  perkiraan_kembali?: string
): Promise<{ error?: string }> {
  const { year: outY, month: outM, day: outD } = jakartaDateParts(tanggal_keluar);
  const startMs = Date.UTC(outY, outM - 1, outD);

  let endMs = startMs;
  if (perkiraan_kembali) {
    const { year: retY, month: retM, day: retD } = jakartaDateParts(perkiraan_kembali);
    endMs = Date.UTC(retY, retM - 1, retD);
  }

  let isWeekend = false;
  for (let t = startMs; t <= endMs; t += 86400000) {
    const d = new Date(t).getDay(); // 0 = Minggu, 6 = Sabtu
    if (d === 0 || d === 6) {
      isWeekend = true;
      break;
    }
  }

  if (isWeekend) {
    try {
      if (userName) {
        const activityData = await getDailyActivityData();
        const clean = (s: string) => s.toLowerCase().replace(/\s+/g, "");
        const userKey = clean(userName);
        const gelara = activityData.gelaraSummaries.find((g) => clean(g.namaGelara) === userKey);

        if (gelara && gelara.totalTercatatMingguan > 0) {
          const persenPelanggaran = (gelara.jumlahAMingguan / gelara.totalTercatatMingguan) * 100;
          if (persenPelanggaran > 10) {
            return {
              error: `Pengajuan ditolak: Abang/Kakak tidak dapat mengajukan izin untuk hari Sabtu/Minggu karena tingkat pelanggaran (Alfa) Abang/Kakak minggu ini mencapai ${persenPelanggaran.toFixed(1)}% (Maksimal 10%).`,
            };
          }
        }
      }
    } catch (err) {
      console.error("Error checking daily activity for weekend permission:", err);
    }
  }

  return {};
}

