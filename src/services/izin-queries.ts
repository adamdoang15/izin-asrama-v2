import { supabase } from "@/lib/supabase";
import { redis } from "@/lib/ratelimit";
import { jakartaDayRange } from "@/lib/format";
import type { IzinRowWithUserJoin, StatusIzin, JenisIzin } from "@/lib/types";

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

  // Ambil data statistik secara paralel:
  // - MENUNGGU & PERLU_REVISI dihitung akumulatif (semua antrean aktif, tanpa filter tanggal dibuat)
  // - SEDANG_KELUAR real-time saat ini
  // - DISETUJUI, SUDAH_KEMBALI, DITOLAK sesuai filter hari ini
  const [queueRes, disetujuiRes, sedangKeluarRes, sudahKembaliRes, ditolakRes] = await Promise.all([
    supabase.from("izin").select("status").in("status", ["MENUNGGU", "PERLU_REVISI"]),
    supabase.from("izin").select("*", { count: "exact", head: true }).eq("status", "DISETUJUI").gte("tanggal_keluar", dayStart).lt("tanggal_keluar", dayEnd),
    supabase.from("izin").select("*", { count: "exact", head: true }).eq("status", "SEDANG_KELUAR"),
    supabase.from("izin").select("*", { count: "exact", head: true }).eq("status", "SUDAH_KEMBALI").gte("returned_at", dayStart).lt("returned_at", dayEnd),
    supabase.from("izin").select("*", { count: "exact", head: true }).eq("status", "DITOLAK").gte("created_at", dayStart).lt("created_at", dayEnd),
  ]);

  if (queueRes.error) console.error("Gagal mengambil antrean izin:", queueRes.error.message);
  if (disetujuiRes.error) console.error("Gagal mengambil disetujui hari ini:", disetujuiRes.error.message);
  if (sedangKeluarRes.error) console.error("Gagal mengambil sedang keluar:", sedangKeluarRes.error.message);
  if (sudahKembaliRes.error) console.error("Gagal mengambil sudah kembali hari ini:", sudahKembaliRes.error.message);
  if (ditolakRes.error) console.error("Gagal mengambil ditolak hari ini:", ditolakRes.error.message);

  for (const row of queueRes.data ?? []) {
    if (row.status in counts) counts[row.status]++;
  }
  counts.DISETUJUI = disetujuiRes.count ?? 0;
  counts.SEDANG_KELUAR = sedangKeluarRes.count ?? 0;
  counts.SUDAH_KEMBALI = sudahKembaliRes.count ?? 0;
  counts.DITOLAK = ditolakRes.count ?? 0;

  if (redis) {
    redis.set(cacheKey, counts, { ex: 60 }).catch(() => {});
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

export async function getCurrentIzinStatus(id: number) {
  const { data, error } = await supabase
    .from("izin")
    .select("id, user_id, status, tanggal_keluar, perkiraan_kembali")
    .eq("id", id)
    .maybeSingle();

  if (error || !data) return null;
  return data;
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

