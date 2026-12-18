"use client";

import React, { useState } from "react";
import { pdf } from "@react-pdf/renderer";
import SPPDFDocument from "./SPPDFDocument";
import type { GelaraSummary, AbsentActivityRecord } from "@/services/daily-activity.service";

interface SPPDFDownloadButtonProps {
  monthLabel: string;
  year: number;
  gelara: GelaraSummary;
  absences: AbsentActivityRecord[];
}

export default function SPPDFDownloadButton({
  monthLabel,
  year,
  gelara,
  absences,
}: SPPDFDownloadButtonProps) {
  const [isGenerating, setIsGenerating] = useState(false);

  // Konversi nama bulan Indonesia ke romawi
  const bulanRomawi: Record<string, string> = {
    Januari: "I", Februari: "II", Maret: "III", April: "IV",
    Mei: "V", Juni: "VI", Juli: "VII", Agustus: "VIII",
    September: "IX", Oktober: "X", November: "XI", Desember: "XII",
  };
  const detectedBulan = bulanRomawi[monthLabel] ?? "I";

  const handleDownload = async () => {
    setIsGenerating(true);
    try {
      const doc = (
        <SPPDFDocument
          monthLabel={monthLabel}
          year={year}
          gelara={gelara}
          absences={absences}
          nomorSurat="___"
          bulanSurat={detectedBulan}
          tahunSurat={String(year)}
        />
      );
      const asPdf = pdf(doc);
      const blob = await asPdf.toBlob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `SPB-Keaktifan-${gelara.namaGelara.replace(/\s+/g, "-")}-${monthLabel}-${year}.pdf`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch (error) {
      console.error(error);
      alert("Gagal membuat PDF");
    } finally {
      setIsGenerating(false);
    }
  };

  return (
    <button
      onClick={() => void handleDownload()}
      disabled={isGenerating}
      className="inline-flex items-center gap-2 rounded-lg bg-teal px-4 py-2 text-xs font-semibold text-white hover:bg-teal-hover transition-colors disabled:opacity-50"
    >
      {isGenerating ? "Membuat PDF..." : "Cetak SPB (≤90%)"}
    </button>
  );
}
