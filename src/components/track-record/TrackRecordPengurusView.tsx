"use client";

import { useState, useMemo, useTransition } from "react";
import { useRouter } from "next/navigation";
import { refreshTrackRecordAction } from "@/app/actions/track-record";
import type { TrackRecordDataResult, TingkatPelanggaran } from "@/services/track-record.service";
import { SearchIcon } from "@/components/icons";

interface TrackRecordPengurusViewProps {
  data: TrackRecordDataResult;
}

export default function TrackRecordPengurusView({ data }: TrackRecordPengurusViewProps) {
  const router = useRouter();
  const [isRefreshing, startTransition] = useTransition();
  const [searchQuery, setSearchQuery] = useState("");
  const [filterTingkat, setFilterTingkat] = useState<"SEMUA" | TingkatPelanggaran>("SEMUA");
  const [selectedGelaraName, setSelectedGelaraName] = useState<string>(
    data.gelaraSummaries[0]?.namaGelara || ""
  );
  const [detailFilterTingkat, setDetailFilterTingkat] = useState<TingkatPelanggaran | "SEMUA">("SEMUA");

  // Filter gelara list
  const filteredGelaraList = useMemo(() => {
    return data.gelaraSummaries.filter((g) => {
      const matchSearch = g.namaGelara.toLowerCase().includes(searchQuery.toLowerCase().trim());
      if (!matchSearch) return false;
      if (filterTingkat === "SEDANG") return g.sedang > 0;
      if (filterTingkat === "BERAT") return g.berat > 0;
      if (filterTingkat === "SANGAT_BERAT") return g.sangatBerat > 0;
      return true;
    });
  }, [data.gelaraSummaries, searchQuery, filterTingkat]);

  // Selected gelara records
  const selectedGelaraItems = useMemo(() => {
    if (!selectedGelaraName) return [];
    const items = data.items.filter((it) => it.namaGelara === selectedGelaraName);
    const activeFilter = detailFilterTingkat !== "SEMUA" ? detailFilterTingkat : filterTingkat;
    if (activeFilter === "SEMUA") return items;
    return items.filter((it) => it.tingkat === activeFilter);
  }, [data.items, selectedGelaraName, filterTingkat, detailFilterTingkat]);

  const selectedSummary = useMemo(() => {
    return data.gelaraSummaries.find((g) => g.namaGelara === selectedGelaraName);
  }, [data.gelaraSummaries, selectedGelaraName]);

  const getTingkatBadge = (tingkat: TingkatPelanggaran) => {
    switch (tingkat) {
      case "SANGAT_BERAT":
        return (
          <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-bold bg-rose-500/10 text-rose-600 dark:text-rose-400 border border-rose-500/20">
            Sangat Berat
          </span>
        );
      case "BERAT":
        return (
          <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-amber-500/10 text-amber-700 dark:text-amber-400 border border-amber-500/20">
            Berat
          </span>
        );
      case "SEDANG":
        return (
          <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-blue-500/10 text-blue-700 dark:text-blue-400 border border-blue-500/20">
            Sedang
          </span>
        );
    }
  };

  function handleRefresh() {
    startTransition(async () => {
      await refreshTrackRecordAction();
      router.refresh();
    });
  }

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-ink sm:text-3xl">
            Track Record Kedisiplinan
          </h1>
          <p className="mt-1 text-sm text-ink-soft">
            Rekam jejak pelanggaran dan pembinaan gelara LKP Doa Bangsa Cicantayan.
          </p>
        </div>

        <button
          type="button"
          onClick={handleRefresh}
          disabled={isRefreshing}
          className="inline-flex items-center gap-2 self-start sm:self-auto px-3.5 py-2 text-xs font-semibold rounded-xl border border-line bg-paper text-ink hover:bg-paper-raised transition-colors cursor-pointer disabled:opacity-60 shadow-sm"
        >
          <svg
            className={`w-3.5 h-3.5 text-teal ${isRefreshing ? "animate-spin" : ""}`}
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.2"
          >
            <path d="M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" />
            <path d="M3 3v5h5" />
            <path d="M3 12a9 9 0 0 0 9 9 9.75 9.75 0 0 0 6.74-2.74L21 16" />
            <path d="M16 21h5v-5" />
          </svg>
          {isRefreshing ? "Menyinkronkan..." : "Segarkan Data"}
        </button>
      </div>

      {/* Metrics Cards */}
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        <button
          type="button"
          onClick={() => setFilterTingkat("SEMUA")}
          className={`glass-panel p-5 text-left transition-all cursor-pointer ${filterTingkat === "SEMUA" ? "ring-2 ring-ink" : "hover:border-line"
            }`}
        >
          <p className="text-xs font-medium text-ink-soft">Total Kasus</p>
          <p className="mt-2 text-2xl font-bold tracking-tight text-ink">
            {data.metrics.totalKasus.toLocaleString("id-ID")}
          </p>
          <p className="mt-1 text-[11px] text-ink-soft">
            {data.metrics.totalGelaraTercatat} gelara tercatat
          </p>
        </button>

        <button
          type="button"
          onClick={() => setFilterTingkat(filterTingkat === "SEDANG" ? "SEMUA" : "SEDANG")}
          className={`glass-panel p-5 text-left transition-all cursor-pointer ${filterTingkat === "SEDANG" ? "ring-2 ring-blue-500 shadow-sm" : "hover:border-blue-500/40"
            }`}
        >
          <p className="text-xs font-medium text-blue-600 dark:text-blue-400">Pelanggaran Sedang</p>
          <p className="mt-2 text-2xl font-bold tracking-tight text-blue-600 dark:text-blue-400">
            {data.metrics.totalSedang.toLocaleString("id-ID")}
          </p>
          <p className="mt-1 text-[11px] text-ink-soft">Program & kehadiran</p>
        </button>

        <button
          type="button"
          onClick={() => setFilterTingkat(filterTingkat === "BERAT" ? "SEMUA" : "BERAT")}
          className={`glass-panel p-5 text-left transition-all cursor-pointer ${filterTingkat === "BERAT" ? "ring-2 ring-amber-500 shadow-sm" : "hover:border-amber-500/40"
            }`}
        >
          <p className="text-xs font-medium text-amber-600 dark:text-amber-400">Pelanggaran Berat</p>
          <p className="mt-2 text-2xl font-bold tracking-tight text-amber-600 dark:text-amber-400">
            {data.metrics.totalBerat.toLocaleString("id-ID")}
          </p>
          <p className="mt-1 text-[11px] text-ink-soft">Kedisiplinan & aturan</p>
        </button >

        <button
          type="button"
          onClick={() => setFilterTingkat(filterTingkat === "SANGAT_BERAT" ? "SEMUA" : "SANGAT_BERAT")}
          className={`glass-panel p-5 text-left transition-all cursor-pointer ${filterTingkat === "SANGAT_BERAT" ? "ring-2 ring-rose-500 shadow-sm" : "hover:border-rose-500/40"
            }`}
        >
          <p className="text-xs font-medium text-rose-600 dark:text-rose-400">Sangat Berat</p>
          <p className="mt-2 text-2xl font-bold tracking-tight text-rose-600 dark:text-rose-400">
            {data.metrics.totalSangatBerat.toLocaleString("id-ID")}
          </p>
          <p className="mt-1 text-[11px] text-ink-soft">Pelanggaran Kode Etik</p>
        </button >
      </div >

      {/* Master-Detail Layout */}
      < div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start" >
        {/* Left Column: Gelara List */}
        < div className="lg:col-span-5 glass-panel p-5 space-y-4" >
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-semibold text-ink">Daftar Gelara</h2>
            <span className="text-xs text-ink-soft">
              {filteredGelaraList.length} dari {data.gelaraSummaries.length}
            </span>
          </div>

          {/* Search Bar */}
          <div className="relative">
            <SearchIcon className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-ink-soft" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari nama gelara..."
              className="w-full pl-9 pr-3 py-2 text-sm rounded-xl border border-line bg-paper text-ink placeholder:text-ink-soft focus:outline-none focus:border-teal focus:ring-1 focus:ring-teal"
            />
          </div>

          {/* Severity Filter Pills */}
          <div className="flex flex-wrap gap-1.5 pt-1">
            {(["SEMUA", "SEDANG", "BERAT", "SANGAT_BERAT"] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setFilterTingkat(t)}
                className={`px-3 py-1 text-xs font-medium rounded-lg transition-colors ${filterTingkat === t
                  ? "bg-ink text-paper-raised font-semibold"
                  : "bg-paper hover:bg-paper-raised text-ink-soft hover:text-ink border border-line/60"
                  }`}
              >
                {t === "SEMUA"
                  ? "Semua"
                  : t === "SEDANG"
                    ? "Sedang"
                    : t === "BERAT"
                      ? "Berat"
                      : "Sangat Berat"}
              </button>
            ))}
          </div>

          {/* Gelara Scrollable List */}
          <div className="divide-y divide-line/40 max-h-[580px] overflow-y-auto pr-1">
            {filteredGelaraList.length === 0 ? (
              <p className="py-8 text-center text-sm text-ink-soft">
                Tidak ada gelara yang cocok dengan pencarian.
              </p>
            ) : (
              filteredGelaraList.map((g) => {
                const isSelected = g.namaGelara === selectedGelaraName;
                return (
                  <button
                    key={g.namaGelara}
                    type="button"
                    onClick={() => {
                      setSelectedGelaraName(g.namaGelara);
                      setDetailFilterTingkat("SEMUA");
                    }}
                    className={`w-full text-left p-3.5 rounded-xl transition-all my-1 flex items-center justify-between gap-3 ${isSelected
                      ? "bg-teal-soft/80 border border-teal/30 shadow-sm"
                      : "hover:bg-paper-raised/60 border border-transparent"
                      }`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <p className="text-sm font-semibold text-ink truncate">
                          {g.namaGelara}
                        </p>
                        {g.spTerakhir && (
                          <span className="shrink-0 px-2 py-0.5 rounded text-[10px] font-bold bg-rose-500/15 text-rose-600 dark:text-rose-400">
                            {g.spTerakhir}
                          </span>
                        )}
                      </div>
                      {g.kodeGelara && (
                        <p className="text-xs text-ink-soft mt-0.5">Kode: {g.kodeGelara}</p>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {g.sangatBerat > 0 && (
                        <span className="w-5 h-5 rounded-full bg-rose-500/20 text-rose-600 text-[11px] font-bold flex items-center justify-center" title="Kasus Sangat Berat">
                          {g.sangatBerat}
                        </span>
                      )}
                      {g.berat > 0 && (
                        <span className="w-5 h-5 rounded-full bg-amber-500/20 text-amber-700 text-[11px] font-bold flex items-center justify-center" title="Kasus Berat">
                          {g.berat}
                        </span>
                      )}
                      <span className="px-2 py-0.5 rounded-md bg-paper text-ink-soft text-xs font-medium border border-line/60">
                        {g.totalKasus} kasus
                      </span>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div >

        {/* Right Column: Timeline Detail */}
        < div className="lg:col-span-7 glass-panel p-6 space-y-6" >
          {
            selectedSummary ? (
              <>
                {/* Profile Card Header */}
                < div className="border-b border-line pb-5" >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2.5">
                        <h2 className="text-xl font-bold text-ink">
                          {selectedSummary.namaGelara}
                        </h2>
                        {selectedSummary.kodeGelara && (
                          <span className="px-2.5 py-0.5 rounded-md text-xs font-semibold bg-paper text-ink-soft border border-line">
                            {selectedSummary.kodeGelara}
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-ink-soft mt-1">
                        Total {selectedSummary.totalKasus} catatan pembinaan
                      </p>
                    </div>

                    <div className="flex items-center gap-2">
                      {selectedSummary.spTerakhir && (
                        <span className="px-3 py-1 rounded-lg text-xs font-bold bg-rose-500 text-white shadow-sm">
                          Status: {selectedSummary.spTerakhir}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Sub-summary counts (Interactive Cards) */}
                  <div className="mt-4 grid grid-cols-3 gap-2 text-center text-xs">
                    <button
                      type="button"
                      onClick={() =>
                        setDetailFilterTingkat(detailFilterTingkat === "SEDANG" ? "SEMUA" : "SEDANG")
                      }
                      className={`rounded-lg p-2.5 border transition-all cursor-pointer ${detailFilterTingkat === "SEDANG"
                          ? "bg-blue-500/20 border-blue-500 ring-2 ring-blue-500/50 shadow-sm"
                          : "bg-blue-500/10 border-blue-500/20 hover:bg-blue-500/15"
                        }`}
                    >
                      <p className="text-blue-700 dark:text-blue-400 font-semibold text-sm">
                        {selectedSummary.sedang}
                      </p>
                      <p className="text-ink-soft text-[11px] mt-0.5">Sedang</p>
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        setDetailFilterTingkat(detailFilterTingkat === "BERAT" ? "SEMUA" : "BERAT")
                      }
                      className={`rounded-lg p-2.5 border transition-all cursor-pointer ${detailFilterTingkat === "BERAT"
                          ? "bg-amber-500/20 border-amber-500 ring-2 ring-amber-500/50 shadow-sm"
                          : "bg-amber-500/10 border-amber-500/20 hover:bg-amber-500/15"
                        }`}
                    >
                      <p className="text-amber-700 dark:text-amber-400 font-semibold text-sm">
                        {selectedSummary.berat}
                      </p>
                      <p className="text-ink-soft text-[11px] mt-0.5">Berat</p>
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        setDetailFilterTingkat(
                          detailFilterTingkat === "SANGAT_BERAT" ? "SEMUA" : "SANGAT_BERAT"
                        )
                      }
                      className={`rounded-lg p-2.5 border transition-all cursor-pointer ${detailFilterTingkat === "SANGAT_BERAT"
                          ? "bg-rose-500/20 border-rose-500 ring-2 ring-rose-500/50 shadow-sm"
                          : "bg-rose-500/10 border-rose-500/20 hover:bg-rose-500/15"
                        }`}
                    >
                      <p className="text-rose-600 dark:text-rose-400 font-semibold text-sm">
                        {selectedSummary.sangatBerat}
                      </p>
                      <p className="text-ink-soft text-[11px] mt-0.5">Sangat Berat</p>
                    </button >
                  </div >
                </div >

                {/* Timeline Cards */}
                < div className="space-y-3.5 max-h-[640px] overflow-y-auto pr-1" >
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-sm font-semibold text-ink">
                      Riwayat Kasus & Pembinaan ({selectedGelaraItems.length})
                      {detailFilterTingkat !== "SEMUA" && (
                        <span className="ml-2 text-xs font-normal text-ink-soft">
                          (Filter: {detailFilterTingkat === "SEDANG" ? "Sedang" : detailFilterTingkat === "BERAT" ? "Berat" : "Sangat Berat"})
                        </span>
                      )}
                    </h3>
                    {detailFilterTingkat !== "SEMUA" && (
                      <button
                        type="button"
                        onClick={() => setDetailFilterTingkat("SEMUA")}
                        className="text-xs text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                      >
                        Tampilkan semua
                      </button>
                    )}
                  </div>

                  {
                    selectedGelaraItems.length === 0 ? (
                      <p className="text-sm text-ink-soft py-8 text-center">
                        Tidak ada catatan pada filter ini.
                      </p>
                    ) : (
                      selectedGelaraItems.map((item) => (
                        <div
                          key={item.id}
                          className="rounded-xl border border-line/60 bg-paper/60 p-4 space-y-2.5 transition-all hover:border-line"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                              {getTingkatBadge(item.tingkat)}
                              {item.klasifikasi && (
                                <span className="text-[11px] text-ink-soft font-medium">
                                  {item.klasifikasi}
                                </span>
                              )}
                            </div>
                            {item.tanggal && (
                              <span className="text-xs text-ink-soft font-medium">
                                {item.tanggal}
                              </span>
                            )}
                          </div>

                          {/* Description */}
                          <p className="text-sm font-medium text-ink leading-relaxed">
                            {item.pelanggaran}
                          </p>

                          {/* Penanganan & Petugas */}
                          <div className="pt-2 border-t border-line/40 flex flex-wrap items-center justify-between gap-2 text-xs">
                            <div className="flex items-center gap-1.5 text-ink-soft">
                              <span className="font-semibold text-ink">Tindakan:</span>
                              <span className="text-teal font-medium">
                                {item.penanganan || "Konseling"}
                              </span>
                            </div>

                            {item.petugas && (
                              <div className="flex items-center gap-1 text-ink-soft text-[11px]">
                                <span>Petugas:</span>
                                <span className="font-medium text-ink">{item.petugas}</span>
                              </div>
                            )}
                          </div>
                        </div>
                      ))
                    )
                  }
                </div >
              </>
            ) : (
              <div className="py-20 text-center text-ink-soft text-sm">
                Pilih salah satu gelara dari daftar sebelah kiri untuk melihat rekam jejaknya.
              </div>
            )}
        </div >
      </div >
    </div >
  );
}

