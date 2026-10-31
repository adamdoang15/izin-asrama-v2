"use client";

import { useActionState, useEffect, useRef, useState, useTransition } from "react";
import { ajukanIzinAction, type AjukanIzinState } from "@/app/santri/actions";
import { formatTanggal } from "@/lib/format";

const initialState: AjukanIzinState = {};

interface IzinFormProps {
  isBlacklisted?: boolean;
  blacklistReason?: string | null;
  blacklistUntil?: string | null;
  hasActiveIzin?: boolean;
  activeIzinStatus?: string | null;
}

function getMaxH2LocalString(): string {
  const now = new Date();
  const future = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 2, 23, 59, 59);
  const offset = future.getTimezoneOffset() * 60000;
  return new Date(future.getTime() - offset).toISOString().slice(0, 16);
}

function getNowLocalString(): string {
  const now = new Date();
  const offset = now.getTimezoneOffset() * 60000;
  const localISOTime = new Date(now.getTime() - offset).toISOString().slice(0, 16);
  return localISOTime;
}

async function getDeviceModel(): Promise<string | undefined> {
  if (typeof window === "undefined") return undefined;
  try {
    const nav = navigator as Navigator & {
      userAgentData?: {
        getHighEntropyValues: (hints: string[]) => Promise<{ model?: string }>;
      };
    };
    if (nav.userAgentData?.getHighEntropyValues) {
      const data = await nav.userAgentData.getHighEntropyValues(["model"]);
      if (data.model) return data.model;
    }

    const ua = navigator.userAgent;
    if (/iphone/i.test(ua)) {
      const maxDim = Math.max(window.screen.width, window.screen.height);
      const minDim = Math.min(window.screen.width, window.screen.height);
      const dpr = window.devicePixelRatio || 1;

      if (minDim === 430 && maxDim === 932) return "iPhone 14 Pro Max / 15-16 Plus & Pro Max";
      if (minDim === 393 && maxDim === 852) return "iPhone 14 Pro / 15 / 15 Pro / 16";
      if (minDim === 428 && maxDim === 926) return "iPhone 12-13 Pro Max / 14 Plus";
      if (minDim === 390 && maxDim === 844) return "iPhone 12 / 12 Pro / 13 / 13 Pro / 14";
      if (minDim === 375 && maxDim === 812) return "iPhone X / XS / 11 Pro / 12-13 mini";
      if (minDim === 414 && maxDim === 896) return dpr === 3 ? "iPhone XS Max / 11 Pro Max" : "iPhone XR / 11";
      if (minDim === 414 && maxDim === 736) return "iPhone 6-8 Plus";
      if (minDim === 375 && maxDim === 667) return "iPhone 6-8 / SE (Gen 2-3)";
      return "iPhone";
    }
  } catch {
    // Graceful fallback
  }
  return undefined;
}

export default function IzinForm({ isBlacklisted, blacklistReason, blacklistUntil, hasActiveIzin, activeIzinStatus }: IzinFormProps) {
  const [state, formAction, pending] = useActionState(ajukanIzinAction, initialState);
  const formRef = useRef<HTMLFormElement>(null);
  const [, startTransition] = useTransition();

  const [tanggalKeluar, setTanggalKeluar] = useState("");
  const [perkiraanKembali, setPerkiraanKembali] = useState("");
  const [validationError, setValidationError] = useState<string | null>(null);
  const [minNow, setMinNow] = useState<string>("");
  const [maxH2, setMaxH2] = useState<string>("");
  const [geoError, setGeoError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isLocating, setIsLocating] = useState(false);

  const handleAjukan = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.preventDefault();
    setGeoError(null);
    setSubmitError(null);

    if (hasActiveIzin) {
      const msg =
        activeIzinStatus === "PERLU_REVISI"
          ? "Pengajuan izin Anda sebelumnya memerlukan perbaikan. Silakan periksa catatan petugas dan kirim revisi pada riwayat pengajuan terlebih dahulu."
          : activeIzinStatus === "MENUNGGU"
          ? "Pengajuan izin Anda sebelumnya masih menunggu persetujuan dari petugas."
          : "Anda masih memiliki izin aktif yang sedang berjalan. Selesaikan izin tersebut terlebih dahulu sebelum mengajukan yang baru.";
      setSubmitError(msg);
      return;
    }

    if (!formRef.current?.checkValidity()) {
      formRef.current?.reportValidity();
      return;
    }

    if (typeof window === "undefined" || !navigator.geolocation) {
      setGeoError("Perangkat Anda tidak mendukung fitur lokasi GPS.");
      return;
    }

    setIsLocating(true);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        setIsLocating(false);
        if (!formRef.current) return;
        const formData = new FormData(formRef.current);
        formData.set("latitude", String(pos.coords.latitude));
        formData.set("longitude", String(pos.coords.longitude));
        const model = await getDeviceModel();
        if (model) formData.set("device_model", model);
        startTransition(() => {
          formAction(formData);
        });
      },
      () => {
        setIsLocating(false);
        setGeoError("Izin lokasi (GPS) wajib diaktifkan untuk mengajukan izin.");
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
    );
  };

  useEffect(() => {
    setMinNow(getNowLocalString());
    setMaxH2(getMaxH2LocalString());
  }, []);

  useEffect(() => {
    if (tanggalKeluar && maxH2 && tanggalKeluar > maxH2) {
      setValidationError("Pengajuan izin paling cepat dapat diajukan H-2 sebelum waktu keluar.");
      return;
    }
    if (tanggalKeluar && perkiraanKembali) {
      if (new Date(perkiraanKembali) <= new Date(tanggalKeluar)) {
        setValidationError("Perkiraan waktu kembali harus lebih lambat dari waktu keluar.");
      } else {
        setValidationError(null);
      }
    } else {
      setValidationError(null);
    }
  }, [tanggalKeluar, perkiraanKembali, maxH2]);

  useEffect(() => {
    if (state.success) {
      formRef.current?.reset();
      setTanggalKeluar("");
      setPerkiraanKembali("");
      setValidationError(null);
      setGeoError(null);
    }
  }, [state.success]);


  if (isBlacklisted) {
    return (
      <div className="rounded-md border border-clay/30 bg-clay/5 p-4 space-y-2 text-clay">
        <div className="flex items-center gap-2 font-semibold text-sm">
          <svg className="w-5 h-5 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
          </svg>
          <span>
            Akun Anda Sedang Diblacklist
            {blacklistUntil && ` sampai ${formatTanggal(blacklistUntil)}`}
          </span>
        </div>
        <p className="text-sm">
          Anda tidak dapat mengajukan izin keluar saat ini.
          {blacklistReason && (
            <span className="block mt-1">
              <span className="font-semibold">Alasan:</span> {blacklistReason}
            </span>
          )}
        </p>
      </div>
    );
  }

  return (
    <form ref={formRef} action={formAction} className="rounded-md border border-line bg-paper-raised p-4 space-y-4">
      <div className="space-y-4">
        <div className="space-y-1.5">
          <label htmlFor="jenis_izin" className="block text-sm font-medium">Jenis izin</label>
          <select id="jenis_izin" name="jenis_izin" required className="w-full rounded-md border border-line bg-paper px-3 py-2 text-sm outline-none focus:border-teal focus:ring-1 focus:ring-teal">
            <option value="HARIAN">Izin harian</option>
            <option value="MENGINAP">Izin menginap</option>
            <option value="REKREASI">Rekreasi</option>
            <option value="KELUARGA">Keperluan keluarga</option>
            <option value="DARURAT">Darurat</option>
          </select>
        </div>
        <div className="space-y-1.5">
          <label htmlFor="tujuan" className="block text-sm font-medium">Tujuan</label>
          <input id="tujuan" name="tujuan" required maxLength={50} placeholder="Contoh: Ke toko kue Cibadak" className="w-full rounded-md border border-line bg-paper px-3 py-2 text-sm outline-none focus:border-teal focus:ring-1 focus:ring-teal" />
        </div>
      </div>
      <div className="space-y-1.5">
        <label htmlFor="alasan" className="block text-sm font-medium">Alasan</label>
        <textarea id="alasan" name="alasan" rows={3} required maxLength={150} placeholder="Jelaskan alasan izin secara singkat" className="w-full rounded-md border border-line bg-paper px-3 py-2 text-sm outline-none focus:border-teal focus:ring-1 focus:ring-teal resize-none" />
      </div>
      <div className="space-y-4">
        <div className="space-y-1.5">
          <label htmlFor="tanggal_keluar" className="block text-sm font-medium">Waktu keluar</label>
          <input
            id="tanggal_keluar"
            name="tanggal_keluar"
            type="datetime-local"
            required
            min={minNow}
            max={maxH2}
            value={tanggalKeluar}
            onChange={(e) => {
              const val = e.target.value;
              setTanggalKeluar(val);
              if (perkiraanKembali && val > perkiraanKembali) {
                setPerkiraanKembali("");
              }
            }}
            className="w-full rounded-md border border-line bg-paper px-3 py-2 text-sm outline-none focus:border-teal focus:ring-1 focus:ring-teal"
          />
        </div>
        <div className="space-y-1.5">
          <label htmlFor="perkiraan_kembali" className="block text-sm font-medium">Perkiraan kembali</label>
          <input
            id="perkiraan_kembali"
            name="perkiraan_kembali"
            type="datetime-local"
            required
            min={tanggalKeluar || minNow}
            value={perkiraanKembali}
            onChange={(e) => setPerkiraanKembali(e.target.value)}
            className="w-full rounded-md border border-line bg-paper px-3 py-2 text-sm outline-none focus:border-teal focus:ring-1 focus:ring-teal"
          />
        </div>
      </div>
      {validationError && (
        <p className="text-sm text-clay" role="alert">
          {validationError}
        </p>
      )}
      {submitError && (
        <p className="text-sm text-clay" role="alert">
          {submitError}
        </p>
      )}
      {geoError && <p className="text-sm text-clay" role="alert">{geoError}</p>}
      {state.error && <p className="text-sm text-clay" role="alert">{state.error}</p>}
      {state.success && <p className="text-sm text-sage" role="status">Pengajuan terkirim dan masuk antrean persetujuan.</p>}
      <button
        type="button"
        onClick={handleAjukan}
        disabled={pending || isLocating || Boolean(validationError)}
        className="rounded-md bg-teal px-4 py-2.5 text-sm font-medium text-paper-raised hover:opacity-90 disabled:opacity-60"
      >
        {isLocating ? "Mengakses GPS..." : pending ? "Mengirim..." : "Ajukan izin"}
      </button>
    </form>
  );
}

