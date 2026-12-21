"use client";

import { useState } from "react";
import {
  LABEL_STATUS_ABSEN,
  LABEL_WAKTU_SHOLAT,
  STATUS_ABSEN_SHOLAT,
  WAKTU_SHOLAT,
  type StatusAbsenSholat,
  type WaktuSholat,
} from "@/lib/absen-sholat";
import { simpanAbsenSholatAction } from "@/app/absen-sholat/actions";

const STATUS_STYLE: Record<StatusAbsenSholat, { active: string; dot: string }> = {
  SUDAH_SHOLAT: { active: "border-sage bg-sage-soft text-sage", dot: "bg-sage" },
  SAKIT: { active: "border-amber bg-amber-soft text-amber", dot: "bg-amber" },
  BERHALANGAN: { active: "border-clay bg-clay-soft text-clay", dot: "bg-clay" },
};

type StatusMap = Partial<Record<WaktuSholat, StatusAbsenSholat>>;

export default function AbsenSholatSantri({
  tanggalLabel,
  initial,
}: {
  tanggalLabel: string;
  initial: StatusMap;
}) {
  const [saved, setSaved] = useState<StatusMap>(initial);
  const [statuses, setStatuses] = useState<StatusMap>(initial);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const terisi = WAKTU_SHOLAT.filter((w) => statuses[w]).length;
  const sudahSholat = WAKTU_SHOLAT.filter((w) => statuses[w] === "SUDAH_SHOLAT").length;
  const dirty = WAKTU_SHOLAT.some((w) => (statuses[w] ?? null) !== (saved[w] ?? null));

  function pilihStatus(waktu: WaktuSholat, status: StatusAbsenSholat) {
    setError(null);
    setSuccess(null);
    setStatuses((prev) => {
      const next = { ...prev };
      if (next[waktu] === status) {
        delete next[waktu];
      } else {
        next[waktu] = status;
      }
      return next;
    });
  }

  async function simpan() {
    setError(null);
    setSuccess(null);
    setSaving(true);
    try {
      const payload = Object.fromEntries(
        WAKTU_SHOLAT.map((w) => [w, statuses[w] ?? null])
      ) as Record<WaktuSholat, StatusAbsenSholat | null>;
      const result = await simpanAbsenSholatAction({ statuses: payload });
      if (result.error) {
        setError(result.error);
      } else {
        setSaved({ ...statuses });
        setSuccess("Absen sholat tersimpan.");
      }
    } catch {
      setError("Terjadi kesalahan saat menyimpan absen sholat.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-8">
      <div className="max-w-2xl">
        <h1 className="text-5xl md:text-7xl font-bold tracking-tighter text-ink leading-tight">
          Absen Sholat.
        </h1>
        <p className="mt-4 text-lg font-medium leading-relaxed text-ink-soft md:text-xl">
          Catat pelaksanaan sholat 5 waktu untuk {tanggalLabel}. Pilih status tiap waktu, klik lagi untuk membatalkan, lalu tekan Simpan Absen.
        </p>
      </div>

      <section className="glass-panel overflow-hidden">
        <div className="flex flex-col gap-4 border-b border-line/70 p-6 sm:flex-row sm:items-center sm:justify-between sm:p-8">
          <div>
            <p className="text-3xl font-bold tracking-tight text-ink">
              {terisi} <span className="text-lg font-semibold text-ink-soft">dari 5 waktu tercatat</span>
            </p>
            <p className="mt-1 text-sm font-medium text-ink-soft">
              {sudahSholat} sudah sholat · {terisi - sudahSholat} sakit/berhalangan
            </p>
          </div>
          <div className="flex gap-1.5" aria-hidden="true">
            {WAKTU_SHOLAT.map((w) => {
              const status = statuses[w];
              return (
                <span
                  key={w}
                  className={`h-2.5 w-8 rounded-full ${
                    status ? STATUS_STYLE[status].dot : "bg-line"
                  }`}
                />
              );
            })}
          </div>
        </div>

        <ul className="divide-y divide-line/70">
          {WAKTU_SHOLAT.map((waktu, index) => {
            const dipilih = statuses[waktu];
            return (
              <li
                key={waktu}
                className="flex flex-col gap-4 p-6 sm:flex-row sm:items-center sm:justify-between sm:p-8"
              >
                <div className="flex items-center gap-4">
                  <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full border border-line text-sm font-semibold text-ink-soft">
                    {index + 1}
                  </span>
                  <div>
                    <p className="text-xl font-bold tracking-tight text-ink">{LABEL_WAKTU_SHOLAT[waktu]}</p>
                    <p className="text-xs font-medium text-ink-soft">
                      {dipilih ? LABEL_STATUS_ABSEN[dipilih] : "Belum dicatat"}
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-2 sm:grid-cols-3" role="group" aria-label={`Status sholat ${LABEL_WAKTU_SHOLAT[waktu]}`}>
                  {STATUS_ABSEN_SHOLAT.map((status) => {
                    const active = dipilih === status;
                    return (
                      <button
                        key={status}
                        type="button"
                        aria-pressed={active}
                        disabled={saving}
                        title={active ? "Klik lagi untuk membatalkan pilihan" : undefined}
                        onClick={() => pilihStatus(waktu, status)}
                        className={`inline-flex items-center justify-center gap-2 rounded-lg border px-4 py-2.5 text-sm font-semibold transition-colors cursor-pointer disabled:cursor-wait disabled:opacity-60 ${
                          active
                            ? STATUS_STYLE[status].active
                            : "border-line bg-paper-raised/40 text-ink-soft hover:border-ink/30 hover:text-ink"
                        }`}
                      >
                        <span
                          className={`h-1.5 w-1.5 rounded-full ${
                            active ? STATUS_STYLE[status].dot : "bg-line"
                          }`}
                        />
                        {LABEL_STATUS_ABSEN[status]}
                      </button>
                    );
                  })}
                </div>
              </li>
            );
          })}
        </ul>

        <div className="flex flex-col gap-4 border-t border-line/70 p-6 sm:flex-row sm:items-center sm:justify-between sm:p-8">
          <div className="text-sm font-medium" aria-live="polite">
            {error ? (
              <p role="alert" className="text-clay">
                {error}
              </p>
            ) : success ? (
              <p className="text-sage">{success}</p>
            ) : dirty ? (
              <p className="text-amber">Ada perubahan belum disimpan.</p>
            ) : (
              <p className="text-ink-soft">Pilihan tersimpan otomatis setelah menekan Simpan Absen.</p>
            )}
          </div>
          <button
            type="button"
            onClick={simpan}
            disabled={!dirty || saving}
            className="inline-flex shrink-0 items-center justify-center rounded-lg bg-teal px-6 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-teal-hover cursor-pointer disabled:cursor-not-allowed disabled:opacity-50"
          >
            {saving ? "Menyimpan..." : "Simpan Absen"}
          </button>
        </div>
      </section>
    </div>
  );
}
