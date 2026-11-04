"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type ExcelJS from "exceljs";
import type { DailyActivityDataResult, GelaraSummary } from "@/services/daily-activity.service";
import DailyActivitySummary from "./DailyActivitySummary";
import DailyActivityDetail from "./DailyActivityDetail";
import KelasStatistikTable from "./KelasStatistikTable";

export default function DailyActivityPengurusView({
  initialData,
}: {
  initialData: DailyActivityDataResult;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [selectedGelaraForDetail, setSelectedGelaraForDetail] =
    useState<GelaraSummary | null>(null);
  const [overviewTab, setOverviewTab] = useState<"mingguan" | "bulanan" | "tahunan">("mingguan");
  const [isExporting, setIsExporting] = useState(false);

  const currentWeek =
    initialData.weeks.find((w) => w.id === initialData.selectedWeekId) ||
    initialData.weeks[0];

  const {
    avgWeeklyProgress,
    avgMonthlyProgress,
    totalWeeklyA,
    totalWeeklyS,
    totalWeeklyI,
    totalMonthlyA,
    totalMonthlyS,
    totalMonthlyI,
  } = useMemo(() => {
    const validWeekly = initialData.gelaraSummaries.filter((s) => s.progressMingguan !== null);
    const avgWeekly =
      validWeekly.length > 0
        ? Number(
          (
            validWeekly.reduce((acc, s) => acc + (s.progressMingguan ?? 0), 0) /
            validWeekly.length
          ).toFixed(1)
        )
        : null;

    const validMonthly = initialData.gelaraSummaries.filter((s) => s.progressBulanan !== null);
    const avgMonthly =
      validMonthly.length > 0
        ? Number(
          (
            validMonthly.reduce((acc, s) => acc + (s.progressBulanan ?? 0), 0) /
            validMonthly.length
          ).toFixed(1)
        )
        : null;

    let wA = 0, wS = 0, wI = 0;
    let mA = 0, mS = 0, mI = 0;

    initialData.gelaraSummaries.forEach((s) => {
      wA += s.jumlahAMingguan;
      wS += s.jumlahSMingguan || 0;
      wI += s.jumlahIMingguan || 0;
      mA += s.jumlahABulanan;
      mS += s.jumlahSBulanan || 0;
      mI += s.jumlahIBulanan || 0;
    });

    return {
      avgWeeklyProgress: avgWeekly,
      avgMonthlyProgress: avgMonthly,
      totalWeeklyA: wA,
      totalWeeklyS: wS,
      totalWeeklyI: wI,
      totalMonthlyA: mA,
      totalMonthlyS: mS,
      totalMonthlyI: mI,
    };
  }, [initialData.gelaraSummaries]);

  // Placeholder untuk tahunan
  const dummyYearlyProgress = 92.5;
  const totalYearlyA = 45;
  const totalYearlyS = 12;
  const totalYearlyI = 8;

  function handleFilterChange(params: {
    weekId?: string;
    monthId?: string;
    date?: string;
    gelara?: string;
  }) {
    const sp = new URLSearchParams();
    if (params.weekId) sp.set("week", params.weekId);
    if (params.monthId) sp.set("month", params.monthId);
    if (params.date) sp.set("date", params.date);
    if (params.gelara) sp.set("gelara", params.gelara);
    
    startTransition(() => {
      router.push(`/daily-activity?${sp.toString()}`);
    });
  }

  const handleDownloadExcel = async () => {
    try {
      setIsExporting(true);
      const ExcelJS = await import("exceljs");
      const workbook = new ExcelJS.Workbook();
      workbook.creator = "Izin Asrama";
      workbook.created = new Date();

      const borderStyle: Partial<ExcelJS.Borders> = {
        top: { style: "thin", color: { argb: "FFCBD5E1" } },
        left: { style: "thin", color: { argb: "FFCBD5E1" } },
        bottom: { style: "thin", color: { argb: "FFCBD5E1" } },
        right: { style: "thin", color: { argb: "FFCBD5E1" } },
      };

      const headerFill: ExcelJS.Fill = {
        type: "pattern",
        pattern: "solid",
        fgColor: { argb: "FF0C2438" }, // Deep Navy khas Izin Asrama
      };

      const headerFont: Partial<ExcelJS.Font> = {
        name: "Calibri",
        size: 11,
        bold: true,
        color: { argb: "FFFFFFFF" },
      };

      // ----------------------------------------------------
      // 1. SHEET 1: Rincian Gelara
      // ----------------------------------------------------
      const sheetGelara = workbook.addWorksheet("Rincian Gelara", {
        views: [{ showGridLines: true }],
      });

      sheetGelara.columns = [
        { key: "no", width: 8 },
        { key: "nama", width: 34 },
        { key: "progress", width: 22 },
        { key: "alpha", width: 24 },
      ];

      // Baris 1: Judul Laporan
      sheetGelara.mergeCells("A1:D1");
      const titleGelara = sheetGelara.getCell("A1");
      titleGelara.value = `LAPORAN AKTIVITAS GELARA - BULAN ${initialData.month.label.toUpperCase()}`;
      titleGelara.font = { name: "Calibri", size: 14, bold: true, color: { argb: "FF0C2438" } };
      titleGelara.alignment = { vertical: "middle", horizontal: "center" };
      titleGelara.fill = {
        type: "pattern",
        pattern: "solid",
        fgColor: { argb: "FFF0FDFA" }, // Soft Teal Accent
      };
      sheetGelara.getRow(1).height = 36;

      // Baris 2: Subtitle / Tanggal Download
      sheetGelara.mergeCells("A2:D2");
      const subGelara = sheetGelara.getCell("A2");
      const nowFormatted = new Date().toLocaleDateString("id-ID", {
        day: "numeric",
        month: "long",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      });
      subGelara.value = `Diunduh pada: ${nowFormatted} WIB`;
      subGelara.font = { name: "Calibri", size: 9, italic: true, color: { argb: "FF64748B" } };
      subGelara.alignment = { vertical: "middle", horizontal: "center" };
      sheetGelara.getRow(2).height = 20;

      // Baris 3: Pemisah
      sheetGelara.getRow(3).height = 10;

      // Baris 4: Header Tabel
      const headerGelaraRow = sheetGelara.getRow(4);
      headerGelaraRow.values = ["No.", "Nama Gelara", "Progress Bulanan", "Progress Alfa Bulanan"];
      headerGelaraRow.height = 28;
      headerGelaraRow.eachCell((cell, colNumber) => {
        cell.fill = headerFill;
        cell.font = headerFont;
        cell.alignment = {
          vertical: "middle",
          horizontal: colNumber === 2 ? "left" : "center",
        };
        cell.border = borderStyle;
      });

      // Baris Data
      initialData.gelaraSummaries.forEach((s, idx) => {
        const rowNumber = idx + 5;
        const row = sheetGelara.getRow(rowNumber);
        const persenAlphaBulanan = s.totalTercatatBulanan > 0
          ? Number(((s.jumlahABulanan / s.totalTercatatBulanan) * 100).toFixed(1))
          : null;

        row.values = [
          idx + 1,
          s.namaGelara,
          s.progressBulanan !== null ? `${s.progressBulanan}%` : "-",
          persenAlphaBulanan !== null ? `${persenAlphaBulanan}%` : "-",
        ];
        row.height = 22;

        const isOdd = idx % 2 === 1;
        const rowBg = isOdd ? "FFF8FAFC" : "FFFFFFFF";

        row.eachCell((cell, colNumber) => {
          cell.font = { name: "Calibri", size: 10.5 };
          cell.border = borderStyle;
          cell.fill = {
            type: "pattern",
            pattern: "solid",
            fgColor: { argb: rowBg },
          };
          cell.alignment = {
            vertical: "middle",
            horizontal: colNumber === 2 ? "left" : "center",
          };
        });
      });

      // ----------------------------------------------------
      // 2. SHEET 2: Statistik Kelas
      // ----------------------------------------------------
      if (initialData.kelasStatistikBulanan && initialData.kelasStatistikBulanan.length > 0) {
        const sheetKelas = workbook.addWorksheet("Statistik Kelas", {
          views: [{ showGridLines: true }],
        });

        sheetKelas.columns = [
          { key: "no", width: 8 },
          { key: "kelas", width: 18 },
          { key: "santri", width: 16 },
          { key: "sholat_prog", width: 18 },
          { key: "sholat_a", width: 15 },
          { key: "sholat_s", width: 15 },
          { key: "sholat_i", width: 15 },
          { key: "overall_prog", width: 24 },
          { key: "overall_a", width: 15 },
          { key: "overall_s", width: 15 },
          { key: "overall_i", width: 15 },
        ];

        // Baris 1: Judul
        sheetKelas.mergeCells("A1:K1");
        const titleKelas = sheetKelas.getCell("A1");
        titleKelas.value = `STATISTIK AKTIVITAS PER KELAS - BULAN ${initialData.month.label.toUpperCase()}`;
        titleKelas.font = { name: "Calibri", size: 14, bold: true, color: { argb: "FF0C2438" } };
        titleKelas.alignment = { vertical: "middle", horizontal: "center" };
        titleKelas.fill = {
          type: "pattern",
          pattern: "solid",
          fgColor: { argb: "FFF0FDFA" },
        };
        sheetKelas.getRow(1).height = 36;

        // Baris 2: Subtitle
        sheetKelas.mergeCells("A2:K2");
        const subKelas = sheetKelas.getCell("A2");
        subKelas.value = `Diunduh pada: ${nowFormatted} WIB`;
        subKelas.font = { name: "Calibri", size: 9, italic: true, color: { argb: "FF64748B" } };
        subKelas.alignment = { vertical: "middle", horizontal: "center" };
        sheetKelas.getRow(2).height = 20;

        // Baris 3: Pemisah
        sheetKelas.getRow(3).height = 10;

        // Baris 4: Header
        const headerKelasRow = sheetKelas.getRow(4);
        headerKelasRow.values = [
          "No.",
          "Kelas",
          "Jumlah Gelara",
          "Progress Sholat",
          "Alpha Sholat",
          "Sakit Sholat",
          "Izin Sholat",
          "Progress Keseluruhan",
          "Alpha Total",
          "Sakit Total",
          "Izin Total",
        ];
        headerKelasRow.height = 28;
        headerKelasRow.eachCell((cell, colNumber) => {
          cell.fill = headerFill;
          cell.font = headerFont;
          cell.alignment = {
            vertical: "middle",
            horizontal: colNumber === 2 ? "left" : "center",
          };
          cell.border = borderStyle;
        });

        // Baris Data
        initialData.kelasStatistikBulanan.forEach((k, idx) => {
          const rowNumber = idx + 5;
          const row = sheetKelas.getRow(rowNumber);
          row.values = [
            idx + 1,
            k.kelas === "Tanpa Kelas" ? "Tanpa Kelas" : `Kelas ${k.kelas}`,
            k.jumlahSantri,
            k.sholatProgress !== null ? `${k.sholatProgress}%` : "-",
            k.sholatAlpha,
            k.sholatSakit,
            k.sholatIzin,
            k.overallProgress !== null ? `${k.overallProgress}%` : "-",
            k.overallAlpha,
            k.overallSakit,
            k.overallIzin,
          ];
          row.height = 22;

          const isOdd = idx % 2 === 1;
          const rowBg = isOdd ? "FFF8FAFC" : "FFFFFFFF";

          row.eachCell((cell, colNumber) => {
            cell.font = { name: "Calibri", size: 10.5 };
            cell.border = borderStyle;
            cell.fill = {
              type: "pattern",
              pattern: "solid",
              fgColor: { argb: rowBg },
            };
            cell.alignment = {
              vertical: "middle",
              horizontal: colNumber === 2 ? "left" : "center",
            };
          });
        });
      }

      // Generate file buffer & trigger download
      const buffer = await workbook.xlsx.writeBuffer();
      const blob = new Blob([buffer], {
        type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      });
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `Laporan_Aktivitas_${initialData.month.label.replace(/\s+/g, "_")}.xlsx`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      window.URL.revokeObjectURL(url);
    } catch (error) {
      console.error("Failed to export to Excel", error);
    } finally {
      setIsExporting(false);
    }
  };

  return (
    <main className={`flex-1 max-w-6xl mx-auto w-full px-6 py-12 md:py-20 space-y-12 transition-all duration-500 ${isPending ? "opacity-50 pointer-events-none cursor-wait" : "opacity-100"}`}>

      {/* Page Header */}
      <div className="max-w-3xl flex flex-col items-start gap-6">
        <div>
          <h1 className="text-5xl md:text-7xl font-bold tracking-tighter text-ink leading-tight">
            Aktivitas Harian.
          </h1>
          <p className="mt-6 text-lg font-medium text-ink-soft md:text-xl leading-relaxed">
            Monitoring pelaksanaan aktivitas harian gelara, persentase progress mingguan & bulanan, serta rekap ketidakhadiran pada <span className="text-teal font-bold">{initialData.month.label}</span>.
          </p>
        </div>
      </div>



      {/* Overview Stat Cards */}
      <section className="glass-panel p-8 md:p-10 shadow-sm flex flex-col gap-8">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-line/50 pb-4">
          <h2 className="text-xl font-bold tracking-tight text-ink">Ringkasan</h2>
          <div className="flex rounded-xl bg-paper-raised/40 dark:bg-ink/10 p-1 border border-line/50 w-fit">
            {(["mingguan", "bulanan", "tahunan"] as const).map((tab) => (
              <button
                key={tab}
                onClick={() => setOverviewTab(tab)}
                className={`px-4 py-2 text-[10px] font-bold uppercase tracking-widest rounded-lg transition-all ${overviewTab === tab
                    ? "bg-ink text-paper-raised shadow-md"
                    : "text-ink-soft hover:bg-white/40 hover:text-ink"
                  }`}
              >
                {tab}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-col md:flex-row gap-8">
          {/* Main Stat */}
          <div className="w-full md:w-5/12 flex flex-col justify-center items-center text-center p-8 rounded-3xl border border-teal/30 bg-teal-soft/80 backdrop-blur-sm shadow-sm transition-transform hover:scale-[1.02]">
            <p className="text-[10px] font-bold uppercase tracking-widest text-teal mb-3">Rata-rata Progress</p>
            <p className="text-7xl lg:text-8xl font-black text-teal tracking-tighter">
              {overviewTab === "mingguan" && (avgWeeklyProgress !== null ? `${avgWeeklyProgress}%` : "—")}
              {overviewTab === "bulanan" && (avgMonthlyProgress !== null ? `${avgMonthlyProgress}%` : "—")}
              {overviewTab === "tahunan" && `${dummyYearlyProgress}%`}
            </p>
            <p className="text-[10px] font-bold uppercase tracking-widest text-teal/70 mt-4">
              {overviewTab === "mingguan" ? currentWeek.shortLabel : overviewTab === "bulanan" ? initialData.month.label : "TA 2026/2027 (Juli - Juni)"}
            </p>
          </div>

          {/* Secondary Stats Grid */}
          <div className="w-full md:w-7/12 grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="col-span-1 sm:col-span-2 rounded-3xl border border-line/50 bg-paper-raised/40 dark:bg-ink/10 p-8 flex items-center justify-between shadow-sm backdrop-blur-sm transition-transform hover:scale-[1.01]">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-widest text-ink-soft mb-1">Total Gelara</p>
                <p className="text-xs font-medium text-ink-soft opacity-80">
                  {initialData.totalSheetsCount || initialData.sheetNames?.length || 0} sheet terhubung
                </p>
              </div>
              <p className="text-5xl lg:text-6xl font-bold text-ink tracking-tight">{initialData.gelaraSummaries.length}</p>
            </div>

            <div className="rounded-3xl border border-line/50 bg-paper-raised/40 dark:bg-ink/10 p-8 flex flex-col justify-center shadow-sm backdrop-blur-sm transition-transform hover:scale-[1.02]">
              <p className="text-[10px] font-bold uppercase tracking-widest text-ink-soft mb-3">Total Alpha</p>
              <p className="text-5xl font-black text-clay tracking-tight">
                {overviewTab === "mingguan" ? totalWeeklyA : overviewTab === "bulanan" ? totalMonthlyA : totalYearlyA}
              </p>
            </div>

            <div className="rounded-3xl border border-line/50 bg-paper-raised/40 dark:bg-ink/10 p-8 flex flex-col justify-center shadow-sm backdrop-blur-sm transition-transform hover:scale-[1.02]">
              <p className="text-[10px] font-bold uppercase tracking-widest text-ink-soft mb-3">Sakit & Izin</p>
              <div className="flex items-baseline gap-2">
                <span className="text-4xl font-black text-amber-600 dark:text-amber-400 tracking-tight">
                  {overviewTab === "mingguan" ? totalWeeklyS : overviewTab === "bulanan" ? totalMonthlyS : totalYearlyS}
                </span>
                <span className="text-[10px] font-bold uppercase tracking-widest text-ink-soft">Sakit</span>
                <span className="text-ink-soft mx-1 opacity-30">/</span>
                <span className="text-4xl font-black text-sky-600 dark:text-sky-400 tracking-tight">
                  {overviewTab === "mingguan" ? totalWeeklyI : overviewTab === "bulanan" ? totalMonthlyI : totalYearlyI}
                </span>
                <span className="text-[10px] font-bold uppercase tracking-widest text-ink-soft">Izin</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Per-Class Statistics */}
      <KelasStatistikTable
        mingguanStats={initialData.kelasStatistikMingguan || []}
        bulananStats={initialData.kelasStatistikBulanan || []}
        selectedWeekLabel={currentWeek.label}
        selectedMonthLabel={initialData.month.label}
      />

      {/* Summary Table / Cards */}
      <section className="glass-panel p-8 md:p-10 shadow-sm overflow-hidden">
        <div className="mb-8 border-b border-line/50 pb-6 flex flex-col md:flex-row md:items-end justify-between gap-6">
          <div>
            <h2 className="text-[10px] font-bold uppercase tracking-widest text-ink-soft mb-1">Data</h2>
            <h2 className="text-3xl font-bold tracking-tight text-ink">Rincian Gelara</h2>
          </div>

          <div className="flex flex-col sm:flex-row items-center gap-4 w-full md:w-auto">
            <button
              onClick={handleDownloadExcel}
              disabled={isExporting}
              className="group flex items-center justify-center gap-2 rounded-xl border border-ink/20 dark:border-line bg-transparent px-4 py-2.5 text-sm font-semibold text-ink transition-all hover:border-ink hover:bg-ink/5 focus:outline-none focus:ring-2 focus:ring-ink/50 w-full sm:w-auto disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
              title="Download Excel"
            >
              {isExporting ? (
                <>
                  <svg className="animate-spin -ml-1 mr-1 h-4 w-4 text-ink" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
                    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                    <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z"></path>
                  </svg>
                  <span>Mengekspor...</span>
                </>
              ) : (
                <>
                  <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="opacity-70 group-hover:opacity-100 transition-opacity">
                    <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                    <polyline points="7 10 12 15 17 10" />
                    <line x1="12" x2="12" y1="15" y2="3" />
                  </svg>
                  <span>Download Excel</span>
                </>
              )}
            </button>

            <div className="bg-paper-raised/60 dark:bg-ink/5 p-3 rounded-2xl border border-line/50 flex flex-col sm:flex-row sm:items-center gap-3 shadow-sm w-full md:w-auto">
              <label className="text-[10px] font-bold uppercase tracking-widest text-ink-soft whitespace-nowrap pl-2">Pilih Periode:</label>
              <div className="flex gap-2 w-full sm:w-auto">
                <select
                  value={initialData.selectedMonthId}
                  onChange={(e) => handleFilterChange({ monthId: e.target.value, weekId: initialData.selectedWeekId })}
                  className="w-full sm:w-auto rounded-xl border border-ink/10 dark:border-line bg-white/60 dark:bg-ink/10 px-4 py-2.5 text-sm font-medium text-ink outline-none focus:border-ink dark:focus:border-teal focus:ring-1 focus:ring-ink dark:focus:ring-teal/50 transition-all cursor-pointer hover:bg-white dark:hover:bg-ink/20"
                >
                  {initialData.availableMonths.map((m) => (
                    <option key={m.id} value={m.id} className="bg-paper text-ink font-medium">{m.label}</option>
                  ))}
                </select>
                <select
                  value={initialData.selectedWeekId}
                  onChange={(e) => handleFilterChange({ weekId: e.target.value, monthId: initialData.selectedMonthId })}
                  className="w-full sm:w-auto rounded-xl border border-ink/10 dark:border-line bg-white/60 dark:bg-ink/10 px-4 py-2.5 text-sm font-medium text-ink outline-none focus:border-ink dark:focus:border-teal focus:ring-1 focus:ring-ink dark:focus:ring-teal/50 transition-all cursor-pointer hover:bg-white dark:hover:bg-ink/20"
                >
                  {initialData.weeks.map((w) => (
                    <option key={w.id} value={w.id} className="bg-paper text-ink font-medium">{w.label}</option>
                  ))}
                </select>
              </div>
            </div>
          </div>
        </div>
        <div className="rounded-xl overflow-hidden border border-line/50">
          <DailyActivitySummary
            summaries={initialData.gelaraSummaries}
            onSelectGelara={(summary) => setSelectedGelaraForDetail(summary)}
            selectedWeekLabel={currentWeek.label}
            selectedMonthLabel={initialData.month.label}
          />
        </div>
      </section>

      {/* Gelara Detail Modal */}
      {selectedGelaraForDetail && (
        <DailyActivityDetail
          summary={selectedGelaraForDetail}
          currentWeek={currentWeek}
          absentActivities={initialData.absentActivities}
          monthLabel={initialData.month.label.replace(/\s\d{4}$/, "")}
          year={initialData.month.year}
          onClose={() => setSelectedGelaraForDetail(null)}
        />
      )}
    </main>
  );
}
