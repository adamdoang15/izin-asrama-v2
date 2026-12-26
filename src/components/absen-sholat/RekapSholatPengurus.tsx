"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  LABEL_STATUS_ABSEN,
  LABEL_WAKTU_SHOLAT,
  WAKTU_SHOLAT,
  type StatusAbsenSholat,
} from "@/lib/absen-sholat";
import { SearchIcon } from "@/components/icons";
import type { RekapSantri } from "@/services/absen-sholat.service";

const STATUS_PILL: Record<StatusAbsenSholat, string> = {
  SUDAH_SHOLAT: "bg-sage-soft text-sage",
  SAKIT: "bg-amber-soft text-amber",
  BERHALANGAN: "bg-clay-soft text-clay",
};

const STATUS_SHORT: Record<StatusAbsenSholat, string> = {
  SUDAH_SHOLAT: "Sudah",
  SAKIT: "Sakit",
  BERHALANGAN: "Berhalangan",
};

export default function RekapSholatPengurus({
  tanggal,
  today,
  tanggalLabel,
  rows,
}: {
  tanggal: string;
  today: string;
  tanggalLabel: string;
  rows: RekapSantri[];
}) {
  const router = useRouter();
  const [isNavigating, startTransition] = useTransition();
  const [kelasFilter, setKelasFilter] = useState("SEMUA");
  const [statusFilter, setStatusFilter] = useState("SEMUA");
  const [search, setSearch] = useState("");

  const daftarKelas = useMemo(() => {
    const set = new Set<string>();
    for (const row of rows) set.add(row.kelas?.trim() || "Tanpa kelas");
    return [...set].sort((a, b) => a.localeCompare(b, "id"));
  }, [rows]);

  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((row) => {
      const kelas = row.kelas?.trim() || "Tanpa kelas";
      if (kelasFilter !== "SEMUA" && kelas !== kelasFilter) return false;
      if (statusFilter === "SUDAH" && !row.hasIzin) return false;
      if (statusFilter === "BELUM" && row.hasIzin) return false;
      if (q && !row.name.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [rows, kelasFilter, statusFilter, search]);

  const sudahMelapor = filteredRows.filter((r) => Object.keys(r.statuses).length > 0).length;
  const belumIzin = filteredRows.filter((r) => !r.hasIzin).length;
  const belumMelapor = filteredRows.filter(
    (r) => r.hasIzin && Object.keys(r.statuses).length === 0
  ).length;

  function pilihTanggal(value: string) {
    if (!value) return;
    startTransition(() => {
      router.push(`/absen-sholat?tanggal=${encodeURIComponent(value)}`);
    });
  }

  return (
    <div className="space-y-8">
      <div className="max-w-2xl">
        <h1 className="text-5xl md:text-7xl font-bold tracking-tighter text-ink leading-tight">
          Rekap Sholat.
        </h1>
        <p className="mt-4 text-lg font-medium leading-relaxed text-ink-soft md:text-xl">
          Pantau absen sholat 5 waktu seluruh santri aktif untuk {tanggalLabel}.
        </p>
      </div>

      <section className="glass-panel overflow-hidden">
        <div className="flex flex-col gap-4 border-b border-line/70 p-6 lg:flex-row lg:items-end lg:justify-between lg:p-8">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <label className="block">
              <span className="mb-1.5 block text-xs font-semibold text-ink-soft">Tanggal</span>
              <input
                type="date"
                value={tanggal}
                disabled={isNavigating}
                onChange={(e) => pilihTanggal(e.target.value)}
                className="w-full rounded-lg border border-line bg-paper-raised px-3 py-2 text-sm font-medium text-ink outline-none focus:border-teal"
              />
            </label>
            <label className="block">
              <span className="mb-1.5 block text-xs font-semibold text-ink-soft">Kelas</span>
              <select
                value={kelasFilter}
                onChange={(e) => setKelasFilter(e.target.value)}
                className="w-full rounded-lg border border-line bg-paper-raised px-3 py-2 text-sm font-medium text-ink outline-none focus:border-teal"
              >
                <option value="SEMUA">Semua kelas</option>
                {daftarKelas.map((k) => (
                  <option key={k} value={k}>
                    {k}
                  </option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className="mb-1.5 block text-xs font-semibold text-ink-soft">Status Izin</span>
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="w-full rounded-lg border border-line bg-paper-raised px-3 py-2 text-sm font-medium text-ink outline-none focus:border-teal"
              >
                <option value="SEMUA">Semua</option>
                <option value="SUDAH">Sudah izin</option>
                <option value="BELUM">Belum izin</option>
              </select>
            </label>
            <label className="block">
              <span className="mb-1.5 block text-xs font-semibold text-ink-soft">Cari nama</span>
              <span className="relative block">
                <SearchIcon className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-soft" />
                <input
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Nama santri"
                  className="w-full rounded-lg border border-line bg-paper-raised py-2 pl-9 pr-3 text-sm font-medium text-ink outline-none placeholder:text-ink-soft/70 focus:border-teal"
                />
              </span>
            </label>
          </div>

          {tanggal !== today && (
            <button
              type="button"
              disabled={isNavigating}
              onClick={() => pilihTanggal(today)}
              className="self-start rounded-lg border border-line px-3.5 py-2 text-xs font-semibold text-ink hover:bg-paper-raised transition-colors cursor-pointer disabled:opacity-60"
            >
              Kembali ke hari ini
            </button>
          )}
        </div>

        <div className="grid grid-cols-2 divide-x divide-y divide-line/70 border-b border-line/70 sm:grid-cols-4 sm:divide-y-0">
          <div className="p-5 sm:p-6">
            <p className="text-xs font-semibold text-ink-soft">Santri ditampilkan</p>
            <p className="mt-1 text-3xl font-bold tracking-tight text-ink">{filteredRows.length}</p>
          </div>
          <div className="p-5 sm:p-6">
            <p className="text-xs font-semibold text-ink-soft">Sudah melapor</p>
            <p className="mt-1 text-3xl font-bold tracking-tight text-sage">{sudahMelapor}</p>
          </div>
          <div className="p-5 sm:p-6">
            <p className="text-xs font-semibold text-ink-soft">Belum melapor</p>
            <p className="mt-1 text-3xl font-bold tracking-tight text-clay">{belumMelapor}</p>
          </div>
          <div className="p-5 sm:p-6">
            <p className="text-xs font-semibold text-ink-soft">Belum izin</p>
            <p className="mt-1 text-3xl font-bold tracking-tight text-amber">{belumIzin}</p>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-left text-sm">
            <thead>
              <tr className="border-b border-line/70 text-xs font-semibold text-ink-soft">
                <th className="px-6 py-3 sm:px-8">Nama</th>
                <th className="px-4 py-3">Kelas</th>
                {WAKTU_SHOLAT.map((w) => (
                  <th key={w} className="px-4 py-3 text-center">
                    {LABEL_WAKTU_SHOLAT[w]}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-line/60">
              {filteredRows.length === 0 ? (
                <tr>
                  <td colSpan={2 + WAKTU_SHOLAT.length} className="px-6 py-12 text-center font-medium text-ink-soft sm:px-8">
                    {rows.length === 0
                      ? "Belum ada santri aktif."
                      : "Tidak ada santri yang cocok dengan filter."}
                  </td>
                </tr>
              ) : (
                filteredRows.map((row) => (
                  <tr key={row.id} className="hover:bg-paper/60">
                    <td className="px-6 py-3 font-semibold text-ink sm:px-8">
                      <span className="flex flex-wrap items-center gap-2">
                        {row.name}
                        {!row.hasIzin && (
                          <span className="inline-flex rounded-md bg-clay-soft px-2 py-0.5 text-[11px] font-semibold text-clay">
                            Belum izin
                          </span>
                        )}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-ink-soft">{row.kelas?.trim() || "Tanpa kelas"}</td>
                    {WAKTU_SHOLAT.map((w) => {
                      const status = row.statuses[w];
                      return (
                        <td key={w} className="px-4 py-3 text-center">
                          {status ? (
                            <span
                              title={LABEL_STATUS_ABSEN[status]}
                              className={`inline-flex rounded-md px-2 py-1 text-xs font-semibold ${STATUS_PILL[status]}`}
                            >
                              {STATUS_SHORT[status]}
                            </span>
                          ) : (
                            <span className="text-ink-soft/50">—</span>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
