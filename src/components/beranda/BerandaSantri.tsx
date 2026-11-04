import { formatTanggalWaktu, jakartaDateParts } from "@/lib/format";
import ReturnIzinButton from "@/components/ReturnIzinButton";
import StatusPill from "@/components/StatusPill";
import { JENIS_IZIN_LABEL } from "@/lib/types";
import { syncScheduledIzinStatuses, getRiwayatIzinSantri } from "@/services/izin.service";
import { getUserById, syncBlacklistStatus } from "@/services/user.service";
import IzinForm from "@/components/IzinForm";
import RevisiIzinForm from "@/components/RevisiIzinForm";

export async function BerandaSantri({ userId }: { userId: number }) {
  await Promise.all([syncScheduledIzinStatuses(), syncBlacklistStatus()]);
  const [riwayat, user] = await Promise.all([
    getRiwayatIzinSantri(userId),
    getUserById(userId),
  ]);

  const { year, month, day } = jakartaDateParts();
  const todayStr = `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  const isBlacklisted = Boolean(user?.is_blacklisted) && (!user?.blacklist_until || user.blacklist_until >= todayStr);
  const activeIzin = riwayat.find((i) =>
    ["MENUNGGU", "PERLU_REVISI", "DISETUJUI", "SEDANG_KELUAR"].includes(i.status)
  );
  const hasActiveIzin = Boolean(activeIzin);

  return (
    <main className="flex-1 max-w-4xl mx-auto w-full px-6 py-12 md:py-20 space-y-12 relative z-10">
      {/* Bold Header */}
      <div className="max-w-2xl">
        <h1 className="text-5xl md:text-7xl font-bold tracking-tighter text-ink">
          Halo, {user?.name?.split(" ")[0] || "Gelara"}.
        </h1>
        <p className="mt-4 text-lg font-medium leading-relaxed text-ink-soft md:text-xl">
          Kelola pengajuan izin kamu. Pastikan untuk selalu kembali tepat waktu sesuai pengajuan yang sudah disetujui yaa..
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-12 gap-8">
        {/* Form Section */}
        <section className="md:col-span-5 glass-panel p-8 md:p-10 flex flex-col h-fit">
          <div className="mb-8">
            <h2 className="text-xs font-semibold uppercase tracking-widest text-teal">Ajukan Izin</h2>
            <p className="mt-2 text-3xl font-bold tracking-tight text-ink">Keperluan Baru</p>
          </div>
          <IzinForm isBlacklisted={isBlacklisted} blacklistReason={user?.blacklist_reason} blacklistUntil={user?.blacklist_until} hasActiveIzin={hasActiveIzin} activeIzinStatus={activeIzin?.status} />
        </section>

        {/* History Section */}
        <section className="md:col-span-7 glass-panel p-8 md:p-10">
          <div className="mb-8">
            <h2 className="text-xs font-semibold uppercase tracking-widest text-ink-soft">Aktivitas</h2>
            <p className="mt-2 text-3xl font-bold tracking-tight text-ink">Riwayat Pengajuan</p>
          </div>

          {riwayat.length === 0 ? (
            <div className="rounded-xl border border-line border-dashed bg-white/20 p-10 text-center">
              <p className="text-sm font-medium text-ink-soft">Abang/Kakak belum memiliki riwayat pengajuan izin.</p>
            </div>
          ) : (
            <ul className="space-y-6">
              {riwayat.map((izin) => {
                const approver = izin.approved_by_user?.name ?? null;
                return (
                  <li key={izin.id} className="relative pl-6 before:absolute before:left-0 before:top-2 before:bottom-0 before:w-px before:bg-line">
                    <div className="absolute left-[-4px] top-2.5 h-2.5 w-2.5 rounded-full bg-teal-soft border-2 border-teal"></div>

                    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-3 mb-3">
                          <span className="text-[10px] font-bold uppercase tracking-widest text-teal bg-teal-soft/80 px-2 py-1 rounded-sm">
                            {JENIS_IZIN_LABEL[izin.jenis_izin]}
                          </span>
                          <StatusPill status={izin.status} />
                        </div>

                        <h3 className="text-xl font-bold tracking-tight mt-1 text-ink">{izin.tujuan}</h3>
                        <p className="text-sm font-medium text-ink-soft mt-2 leading-relaxed">{izin.alasan}</p>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 mt-6 pt-6 border-t border-line/50">
                          <div>
                            <p className="text-[10px] font-bold uppercase tracking-widest text-ink-soft mb-1">Waktu Keluar</p>
                            <p className="text-sm font-semibold">{formatTanggalWaktu(izin.tanggal_keluar)}</p>
                          </div>
                          <div>
                            <p className="text-[10px] font-bold uppercase tracking-widest text-ink-soft mb-1">Batas Kembali</p>
                            <p className="text-sm font-semibold">{formatTanggalWaktu(izin.perkiraan_kembali)}</p>
                          </div>
                        </div>

                        <div className="mt-5 space-y-2">
                          {approver && (
                            <p className={`text-xs font-semibold ${izin.status === "DITOLAK" ? "text-clay" : "text-sage"}`}>
                              {izin.status === "DITOLAK" ? "Ditolak" : "Disetujui"} oleh {approver} <span className="opacity-50 mx-1">·</span> {formatTanggalWaktu(izin.approved_at)}
                            </p>
                          )}
                          {izin.returned_at && (
                            <p className={`text-xs font-semibold ${izin.return_status === "TERLAMBAT" ? "text-clay" : "text-sage"}`}>
                              Kembali: {formatTanggalWaktu(izin.returned_at)} <span className="opacity-50 mx-1">·</span> {izin.return_status === "TERLAMBAT" ? `Terlambat ${izin.late_minutes ?? 0} menit` : "Tepat waktu"}
                            </p>
                          )}
                        </div>

                        {izin.catatan_admin && (
                          <div className="mt-5 bg-amber-soft/50 border-l-4 border-amber p-4 rounded-r-md">
                            <p className="text-[10px] font-bold uppercase tracking-widest text-amber mb-1">Catatan Petugas</p>
                            <p className="text-sm font-medium text-amber-900">{izin.catatan_admin}</p>
                          </div>
                        )}
                      </div>
                    </div>

                    {izin.status === "PERLU_REVISI" && (
                      <div className="mt-6">
                        <RevisiIzinForm izin={izin} />
                      </div>
                    )}
                    {izin.status === "SEDANG_KELUAR" && (
                      <div className="mt-6">
                        <ReturnIzinButton id={izin.id} />
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>
    </main>
  );
}

