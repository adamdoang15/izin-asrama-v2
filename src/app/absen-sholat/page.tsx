import { redirect } from "next/navigation";
import Link from "next/link";
import { auth } from "@/lib/auth";
import { todayWibDate, type StatusAbsenSholat, type WaktuSholat } from "@/lib/absen-sholat";
import { getAbsenHariIni, getRekapHarian } from "@/services/absen-sholat.service";
import { checkUnresolvedIzin } from "@/services/izin-rules";
import AbsenSholatSantri from "@/components/absen-sholat/AbsenSholatSantri";
import RekapSholatPengurus from "@/components/absen-sholat/RekapSholatPengurus";

export const dynamic = "force-dynamic";

type SearchParams = Promise<{ tanggal?: string }>;

function formatTanggalPanjang(tanggal: string): string {
  try {
    return new Intl.DateTimeFormat("id-ID", {
      timeZone: "Asia/Jakarta",
      weekday: "long",
      day: "numeric",
      month: "long",
      year: "numeric",
    }).format(new Date(`${tanggal}T12:00:00+07:00`));
  } catch {
    return tanggal;
  }
}

function isValidTanggal(value: string | undefined): value is string {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export default async function AbsenSholatPage({ searchParams }: { searchParams: SearchParams }) {
  const session = await auth();
  if (!session?.user) redirect("/login");

  const today = todayWibDate();

  if (session.user.role === "PENGURUS") {
    const params = await searchParams;
    const tanggal = isValidTanggal(params.tanggal) ? params.tanggal : today;
    const rows = await getRekapHarian(tanggal);
    return (
      <main className="flex-1 max-w-5xl mx-auto w-full px-6 py-12 md:py-20 relative z-10">
        <RekapSholatPengurus
          tanggal={tanggal}
          today={today}
          tanggalLabel={formatTanggalPanjang(tanggal)}
          rows={rows}
        />
      </main>
    );
  }

  const userId = Number(session.user.id);
  const izin = await checkUnresolvedIzin(userId);
  if (izin.error || !izin.hasUnresolved) {
    return (
      <main className="flex-1 max-w-4xl mx-auto w-full px-6 py-12 md:py-20 relative z-10">
        <div className="space-y-8">
          <div className="max-w-2xl">
            <h1 className="text-5xl md:text-7xl font-bold tracking-tighter text-ink leading-tight">
              Absen Sholat.
            </h1>
          </div>
          <section className="glass-panel p-6 sm:p-8 space-y-4">
            <p className="text-lg font-medium leading-relaxed text-ink">
              {izin.error
                ? "Gagal memeriksa status izin. Silakan coba lagi."
                : "Absen sholat hanya dapat diisi oleh gelara yang sudah memiliki pengajuan izin aktif. Silakan ajukan izin terlebih dahulu."}
            </p>
            <Link
              href="/beranda"
              className="inline-flex items-center justify-center rounded-lg bg-teal px-6 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-teal-hover"
            >
              ← Kembali ke Beranda
            </Link>
          </section>
        </div>
      </main>
    );
  }

  const absen = await getAbsenHariIni(userId);
  const initial: Partial<Record<WaktuSholat, StatusAbsenSholat>> = {};
  for (const row of absen) initial[row.waktu_sholat] = row.status;

  return (
    <main className="flex-1 max-w-4xl mx-auto w-full px-6 py-12 md:py-20 relative z-10">
      <AbsenSholatSantri tanggalLabel={formatTanggalPanjang(today)} initial={initial} />
    </main>
  );
}
