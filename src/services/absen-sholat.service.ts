import { supabase } from "@/lib/supabase";
import { todayWibDate, WAKTU_SHOLAT } from "@/lib/absen-sholat";
import type { StatusAbsenSholat, WaktuSholat } from "@/lib/absen-sholat";

export type AbsenSholatRow = {
  id: number;
  user_id: number;
  tanggal: string;
  waktu_sholat: WaktuSholat;
  status: StatusAbsenSholat;
  created_at: string;
  updated_at: string;
};

export type RekapSantri = {
  id: number;
  name: string;
  kelas: string | null;
  statuses: Partial<Record<WaktuSholat, StatusAbsenSholat>>;
};

export async function getAbsenHariIni(userId: number): Promise<AbsenSholatRow[]> {
  const { data, error } = await supabase
    .from("absen_sholat")
    .select("*")
    .eq("user_id", userId)
    .eq("tanggal", todayWibDate());

  if (error) {
    console.error("Gagal mengambil absen sholat hari ini:", error.message);
    return [];
  }
  return data ?? [];
}

export async function simpanAbsenHariIni(
  userId: number,
  statuses: Partial<Record<WaktuSholat, StatusAbsenSholat | null>>
): Promise<{ error?: string }> {
  const tanggal = todayWibDate();
  const entries = WAKTU_SHOLAT.map((w) => [w, statuses[w] ?? null] as const);
  const toUpsert = entries.filter(
    (entry): entry is [WaktuSholat, StatusAbsenSholat] => entry[1] !== null
  );
  const toDelete = entries.filter(([, status]) => status === null).map(([w]) => w);
  const now = new Date().toISOString();

  if (toUpsert.length > 0) {
    const { error } = await supabase.from("absen_sholat").upsert(
      toUpsert.map(([waktu_sholat, status]) => ({
        user_id: userId,
        tanggal,
        waktu_sholat,
        status,
        updated_at: now,
      })),
      { onConflict: "user_id,tanggal,waktu_sholat" }
    );
    if (error) {
      console.error("Gagal menyimpan absen sholat:", error.message);
      return { error: "Gagal menyimpan absen sholat. Silakan coba lagi." };
    }
  }

  if (toDelete.length > 0) {
    const { error } = await supabase
      .from("absen_sholat")
      .delete()
      .eq("user_id", userId)
      .eq("tanggal", tanggal)
      .in("waktu_sholat", toDelete);
    if (error) {
      console.error("Gagal membatalkan absen sholat:", error.message);
      return { error: "Gagal membatalkan absen sholat. Silakan coba lagi." };
    }
  }

  return {};
}

export async function getRekapHarian(tanggal: string): Promise<RekapSantri[]> {
  const { data: santri, error: santriError } = await supabase
    .from("users")
    .select("id, name, kelas")
    .eq("role", "SANTRI")
    .eq("is_active", true)
    .order("name", { ascending: true });

  if (santriError) {
    console.error("Gagal mengambil daftar santri aktif:", santriError.message);
    return [];
  }
  if (!santri?.length) return [];

  const ids = santri.map((s) => s.id);
  const [{ data: absen, error: absenError }, { data: izinAktif, error: izinError }] = await Promise.all([
    supabase
      .from("absen_sholat")
      .select("user_id, waktu_sholat, status")
      .eq("tanggal", tanggal)
      .in("user_id", ids),
    supabase
      .from("izin")
      .select("user_id")
      .in("user_id", ids)
      .in("status", ["MENUNGGU", "PERLU_REVISI", "DISETUJUI", "SEDANG_KELUAR"]),
  ]);

  if (absenError) {
    console.error("Gagal mengambil rekap absen sholat:", absenError.message);
  }
  if (izinError) {
    console.error("Gagal mengambil daftar izin aktif untuk rekap:", izinError.message);
  }

  const byUser = new Map<number, Partial<Record<WaktuSholat, StatusAbsenSholat>>>();
  const peserta = new Set<number>();
  for (const row of absen ?? []) {
    const current = byUser.get(row.user_id) ?? {};
    current[row.waktu_sholat] = row.status;
    byUser.set(row.user_id, current);
    peserta.add(row.user_id);
  }
  for (const row of izinAktif ?? []) peserta.add(row.user_id);

  // Jika query izin gagal, tampilkan semua santri agar rekap tidak kosong.
  const daftar = izinError ? santri : santri.filter((s) => peserta.has(s.id));

  return daftar.map((s) => ({
    id: s.id,
    name: s.name,
    kelas: s.kelas,
    statuses: byUser.get(s.id) ?? {},
  }));
}
