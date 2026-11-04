import { redis } from "@/lib/ratelimit";
import { jakartaDayRange } from "@/lib/format";
import {
  syncScheduledIzinStatuses,
  getIzinCountsHariIni,
  getIzinKeluarHariIni,
  getIzinMenungguPersetujuan,
  fetchPagedIzin,
} from "@/services/izin.service";
import { syncBlacklistStatus } from "@/services/user.service";
import AdminIzinRow from "@/components/AdminIzinRow";
import ExportLaporanForm from "@/components/ExportLaporanForm";
import AdminSemuaPengajuan from "@/components/AdminSemuaPengajuan";
import type { StatusIzin, IzinRowWithUserJoin, IzinWithSantri } from "@/lib/types";

const PAGE_SIZE = 20;

function mapRows(data: IzinRowWithUserJoin[]): IzinWithSantri[] {
  return data.map((row) => ({
    ...row,
    nama_santri: row.users?.name ?? "Tidak diketahui",
    kamar: row.users?.kamar ?? null,
    nama_penyetuju: row.approved_by_user?.name ?? null,
  }));
}

function StatV2({ label, value, tone }: { label: string; value: number; tone: string }) {
  const toneClasses =
    {
      amber: "text-amber bg-amber-soft/80 border-amber/30",
      clay: "text-clay bg-clay-soft/80 border-clay/30",
      teal: "text-teal bg-teal-soft/80 border-teal/30",
      sage: "text-sage bg-sage-soft/80 border-sage/30",
    }[tone] || "text-ink bg-paper-raised/80 border-line/50";

  return (
    <div
      className={`rounded-2xl border p-5 flex flex-col items-start justify-center ${toneClasses} backdrop-blur-sm shadow-sm transition-all duration-300 hover:scale-[1.03]`}
    >
      <p className="text-3xl font-black tracking-tighter mb-1">{value}</p>
      <p className="text-[10px] font-bold uppercase tracking-widest opacity-80 mt-1">{label}</p>
    </div>
  );
}

export async function BerandaPengurus({
  searchParams,
}: {
  searchParams: Promise<{ page?: string; status?: string; q?: string }>;
}) {
  const params = await searchParams;
  const page = Math.max(1, Number(params.page ?? "1") || 1);
  const status = params.status as StatusIzin | undefined;
  const q = (params.q ?? "").trim();
  const { start: dayStart, end: dayEnd } = jakartaDayRange();

  let acquiredLock = true;
  if (redis) {
    try {
      const lockRes = await redis.set("lock:cron:sync_izin", "1", { nx: true, ex: 300 });
      acquiredLock = Boolean(lockRes);
    } catch {
      acquiredLock = true;
    }
  }

  if (acquiredLock) {
    await Promise.all([syncScheduledIzinStatuses(), syncBlacklistStatus()]);
  }

  const [counts, pendingRowsRaw, todayRowsRaw, listResult] = await Promise.all([
    getIzinCountsHariIni(dayStart, dayEnd),
    getIzinMenungguPersetujuan(),
    getIzinKeluarHariIni(dayStart, dayEnd),
    fetchPagedIzin(page, PAGE_SIZE, status, q),
  ]);

  const todayRows = [...mapRows(pendingRowsRaw), ...mapRows(todayRowsRaw)];
  const rows = mapRows(listResult.data);
  const total = listResult.count;

  return (
    <main className="flex-1 max-w-6xl mx-auto w-full px-6 py-12 md:py-20 space-y-12 relative z-10">
      {/* Bold Hero Header */}
      <div className="max-w-3xl">
        <h1 className="text-5xl md:text-7xl font-bold tracking-tighter text-ink leading-tight">
          Dashboard.
        </h1>
        <p className="mt-4 text-lg font-medium leading-relaxed text-ink-soft md:text-xl max-w-xl">
          Pantau dan kelola pengajuan izin, aktivitas harian, serta kepulangan gelara secara real-time.
        </p>
      </div>

      {/* Overview Stats */}
      <section className="glass-panel p-8 md:p-10 shadow-sm">
        <div className="mb-8 border-b border-line/50 pb-6">
          <p className="text-[10px] font-bold uppercase tracking-widest text-teal mb-1">Overview</p>
          <h2 className="text-3xl font-bold tracking-tight text-ink">Statistik Hari Ini</h2>
        </div>
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4">
          <StatV2 label="Menunggu" value={counts.MENUNGGU ?? 0} tone="amber" />
          <StatV2 label="Perlu Revisi" value={counts.PERLU_REVISI ?? 0} tone="clay" />
          <StatV2 label="Disetujui" value={counts.DISETUJUI ?? 0} tone="sage" />
          <StatV2 label="Sedang Keluar" value={counts.SEDANG_KELUAR ?? 0} tone="teal" />
          <StatV2 label="Sudah Kembali" value={counts.SUDAH_KEMBALI ?? 0} tone="sage" />
          <StatV2 label="Ditolak" value={counts.DITOLAK ?? 0} tone="clay" />
        </div>
      </section>

      {/* Two-Column Grid for Live Activity and All Requests */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Live Activity */}
        <section className="lg:col-span-5 glass-panel p-8 md:p-10 flex flex-col h-fit shadow-sm">
          <div className="mb-8 border-b border-line/50 pb-6">
            <h2 className="text-[10px] font-bold uppercase tracking-widest text-ink-soft mb-1">Live</h2>
            <h2 className="text-3xl font-bold tracking-tight text-ink">Aktivitas Saat Ini</h2>
          </div>

          {todayRows.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-line/80 bg-paper-raised/30 dark:bg-ink/5 p-10 text-center flex flex-col items-center justify-center min-h-[250px]">
              <div className="h-12 w-12 rounded-full bg-sage-soft flex items-center justify-center text-sage text-xl mb-4 shadow-sm">
                ✓
              </div>
              <p className="text-base font-bold text-ink tracking-tight">Aman & Terkendali</p>
              <p className="text-xs font-medium text-ink-soft mt-2 max-w-[200px] leading-relaxed">
                Tidak ada pengajuan atau gelara di luar asrama saat ini.
              </p>
            </div>
          ) : (
            <ul className="space-y-4">
              {todayRows.map((i) => (
                <AdminIzinRow key={i.id} izin={i} />
              ))}
            </ul>
          )}
        </section>

        {/* Right Column Wrapper */}
        <div className="lg:col-span-7 space-y-8">
          {/* Export Laporan */}
          <section className="glass-panel p-8 md:p-10 shadow-sm">
            <div className="mb-6 border-b border-line/50 pb-4">
              <h2 className="text-[10px] font-bold uppercase tracking-widest text-ink-soft mb-1">Unduhan</h2>
              <h2 className="text-2xl font-bold tracking-tight text-ink">Ekspor Laporan Izin</h2>
            </div>
            <ExportLaporanForm />
          </section>

          {/* Database Search (Zero-Reload & Instant) */}
          <AdminSemuaPengajuan
            initialRows={rows}
            initialTotal={total}
            initialPage={page}
            initialStatus={status ?? ""}
            initialQ={q}
            pageSize={PAGE_SIZE}
          />
        </div>
      </div>
    </main>
  );
}

