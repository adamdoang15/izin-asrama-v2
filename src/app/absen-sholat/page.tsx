import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { todayWibDate, type StatusAbsenSholat, type WaktuSholat } from "@/lib/absen-sholat";
import { getAbsenHariIni, getRekapHarian } from "@/services/absen-sholat.service";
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

  const absen = await getAbsenHariIni(Number(session.user.id));
  const initial: Partial<Record<WaktuSholat, StatusAbsenSholat>> = {};
  for (const row of absen) initial[row.waktu_sholat] = row.status;

  return (
    <main className="flex-1 max-w-4xl mx-auto w-full px-6 py-12 md:py-20 relative z-10">
      <AbsenSholatSantri tanggalLabel={formatTanggalPanjang(today)} initial={initial} />
    </main>
  );
}
