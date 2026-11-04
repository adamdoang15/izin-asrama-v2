"use client";

import { useActionState, useEffect, useState } from "react";
import {
  setujuiIzinAction,
  tolakIzinAction,
  mintaRevisiIzinAction,
  hapusIzinAction,
  tandaiKembaliManualAction,
  type ActionState,
} from "@/app/admin/actions";
import EditIzinForm from "@/components/EditIzinForm";
import StatusPill from "@/components/StatusPill";
import { formatTanggalWaktu } from "@/lib/format";
import { JENIS_IZIN_LABEL, type IzinWithSantri } from "@/lib/types";

const initialState: ActionState = {};

export interface AdminIzinRowProps {
  izin: IzinWithSantri;
  onActionSuccess?: () => void;
}

export default function AdminIzinRow({ izin, onActionSuccess }: AdminIzinRowProps) {
  const [showTolak, setShowTolak] = useState(false);
  const [showMintaRevisi, setShowMintaRevisi] = useState(false);
  const [showEdit, setShowEdit] = useState(false);
  const [showHapus, setShowHapus] = useState(false);
  const [showKembaliManual, setShowKembaliManual] = useState(false);
  const [approveState, approveAction, approvePending] = useActionState(setujuiIzinAction, initialState);
  const [rejectState, rejectAction, rejectPending] = useActionState(tolakIzinAction, initialState);
  const [revisiState, revisiAction, revisiPending] = useActionState(mintaRevisiIzinAction, initialState);
  const [hapusState, hapusAction, hapusPending] = useActionState(hapusIzinAction, initialState);
  const [kembaliManualState, kembaliManualAction, kembaliManualPending] = useActionState(
    tandaiKembaliManualAction,
    initialState
  );

  useEffect(() => {
    if (
      approveState.success ||
      rejectState.success ||
      revisiState.success ||
      hapusState.success ||
      kembaliManualState.success
    ) {
      onActionSuccess?.();
    }
  }, [
    approveState.success,
    rejectState.success,
    revisiState.success,
    hapusState.success,
    kembaliManualState.success,
    onActionSuccess,
  ]);

  return (
    <li className="rounded-md border border-line bg-paper-raised px-4 py-3.5">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <p className="text-sm font-medium truncate">{izin.nama_santri}{izin.kamar ? ` · ${izin.kamar}` : ""}</p>
          <p className="text-xs text-teal mt-1">{JENIS_IZIN_LABEL[izin.jenis_izin]}</p>
          <p className="text-sm mt-1">{izin.tujuan}</p>
          <p className="text-sm text-ink-soft mt-0.5">{izin.alasan}</p>
          <p className="text-xs text-ink-soft mt-2">Keluar: {formatTanggalWaktu(izin.tanggal_keluar)}</p>
          <p className="text-xs text-ink-soft">Batas kembali: {formatTanggalWaktu(izin.perkiraan_kembali)}</p>
          {izin.approved_by && izin.nama_penyetuju && (
            <p className={`text-xs mt-2 ${izin.status === "DITOLAK" ? "text-clay" : "text-sage"}`}>
              {izin.status === "DITOLAK" ? "Ditolak" : "Disetujui"} oleh {izin.nama_penyetuju} · {formatTanggalWaktu(izin.approved_at)}
            </p>
          )}
          {izin.returned_at && (
            <p className={`text-xs mt-1 ${izin.return_status === "TERLAMBAT" ? "text-clay" : "text-sage"}`}>
              Kembali: {formatTanggalWaktu(izin.returned_at)} · {izin.return_status === "TERLAMBAT" ? `Terlambat ${izin.late_minutes ?? 0} menit` : "Tepat waktu"}
            </p>
          )}
          {izin.catatan_admin && <p className="text-xs text-ink-soft mt-2 border-t border-line pt-2">Catatan: {izin.catatan_admin}</p>}
        </div>
        <StatusPill status={izin.status} />
      </div>

      {izin.status === "MENUNGGU" && (
        <div className="mt-3.5 pt-3.5 border-t border-line">
          {!showTolak && !showMintaRevisi && (
            <div className="flex items-center gap-3 flex-wrap">
              <form action={approveAction}>
                <input type="hidden" name="id" value={izin.id} />
                <button disabled={approvePending} className="rounded-md bg-teal px-3.5 py-1.5 text-sm font-medium text-paper-raised disabled:opacity-60">
                  {approvePending ? "Memproses..." : "Setujui"}
                </button>
              </form>
              <button
                type="button"
                onClick={() => {
                  setShowMintaRevisi(true);
                  setShowTolak(false);
                  setShowKembaliManual(false);
                }}
                className="text-sm text-clay"
              >
                Minta Revisi
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowTolak(true);
                  setShowMintaRevisi(false);
                  setShowKembaliManual(false);
                }}
                className="text-sm text-clay"
              >
                Tolak
              </button>
              {approveState.error && <p className="text-sm text-clay">{approveState.error}</p>}
            </div>
          )}

          {showTolak && (
            <form action={rejectAction} className="space-y-2.5">
              <input type="hidden" name="id" value={izin.id} />
              <textarea name="catatan" rows={2} required placeholder="Alasan penolakan" className="w-full rounded-md border border-line bg-paper px-3 py-2 text-sm resize-none" />
              {rejectState.error && <p className="text-sm text-clay">{rejectState.error}</p>}
              <div className="flex gap-3">
                <button disabled={rejectPending} className="rounded-md bg-clay px-3.5 py-1.5 text-sm font-medium text-paper-raised disabled:opacity-60">{rejectPending ? "Memproses..." : "Kirim penolakan"}</button>
                <button type="button" onClick={() => setShowTolak(false)} className="text-sm text-ink-soft">Batal</button>
              </div>
            </form>
          )}

          {showMintaRevisi && (
            <form action={revisiAction} className="space-y-2.5">
              <input type="hidden" name="id" value={izin.id} />
              <textarea name="catatan" rows={2} required placeholder="Apa yang perlu diperbaiki gelara?" className="w-full rounded-md border border-line bg-paper px-3 py-2 text-sm resize-none" />
              {revisiState.error && <p className="text-sm text-clay">{revisiState.error}</p>}
              <div className="flex gap-3">
                <button disabled={revisiPending} className="rounded-md bg-clay px-3.5 py-1.5 text-sm font-medium text-paper-raised disabled:opacity-60">{revisiPending ? "Mengirim..." : "Kirim ke gelara"}</button>
                <button type="button" onClick={() => setShowMintaRevisi(false)} className="text-sm text-ink-soft">Batal</button>
              </div>
            </form>
          )}
        </div>
      )}

      {izin.status === "SEDANG_KELUAR" && (
        <div className="mt-3.5 pt-3.5 border-t border-line">
          {!showKembaliManual && (
            <div className="flex items-center gap-3 flex-wrap">
              <button
                type="button"
                onClick={() => {
                  setShowKembaliManual(true);
                  setShowEdit(false);
                  setShowHapus(false);
                }}
                className="rounded-md bg-sage px-3.5 py-1.5 text-sm font-medium text-paper-raised hover:opacity-90 transition-opacity"
              >
                Tandai Sudah Kembali (Manual)
              </button>
            </div>
          )}

          {showKembaliManual && (
            <form action={kembaliManualAction} className="space-y-2.5">
              <input type="hidden" name="id" value={izin.id} />
              <div>
                <p className="text-sm font-medium text-ink">
                  Tandai kepulangan gelara secara manual (tanpa validasi GPS)
                </p>
                <p className="text-xs text-ink-soft mt-0.5">
                  Gunakan jika gelara sudah berada di asrama namun terkendala GPS/sinyal. Wajib sertakan alasan.
                </p>
              </div>
              <textarea
                name="alasan"
                rows={2}
                required
                placeholder="Contoh: Gelara sudah tiba di asrama/pos, GPS di HP kendala timeout/sinyal"
                className="w-full rounded-md border border-line bg-paper px-3 py-2 text-sm resize-none"
              />
              {kembaliManualState.error && (
                <p className="text-sm text-clay">{kembaliManualState.error}</p>
              )}
              <div className="flex gap-3">
                <button
                  disabled={kembaliManualPending}
                  className="rounded-md bg-sage px-3.5 py-1.5 text-sm font-medium text-paper-raised disabled:opacity-60"
                >
                  {kembaliManualPending ? "Menyimpan..." : "Konfirmasi Sudah Kembali"}
                </button>
                <button
                  type="button"
                  onClick={() => setShowKembaliManual(false)}
                  className="text-sm text-ink-soft"
                >
                  Batal
                </button>
              </div>
            </form>
          )}
        </div>
      )}

      {izin.status === "PERLU_REVISI" && (
        <div className="mt-3.5 pt-3.5 border-t border-line text-sm text-ink-soft">
          Menunggu gelara merevisi pengajuan ini.
          {izin.catatan_admin && <p className="mt-1 font-medium text-clay">Catatan Petugas: {izin.catatan_admin}</p>}
        </div>
      )}

      {izin.status !== "DIHAPUS" && (
        <div className="mt-3.5 pt-3.5 border-t border-line">
          {!showEdit && !showHapus && (
            <div className="flex items-center gap-4">
              <button
                type="button"
                onClick={() => { setShowEdit(true); setShowHapus(false); setShowKembaliManual(false); }}
                className="text-sm text-teal"
              >
                Edit data
              </button>
              <button
                type="button"
                onClick={() => { setShowHapus(true); setShowEdit(false); setShowKembaliManual(false); }}
                className="text-sm text-clay"
              >
                Hapus pengajuan
              </button>
            </div>
          )}

          {showEdit && <EditIzinForm izin={izin} onClose={() => setShowEdit(false)} onSuccess={onActionSuccess} />}

          {showHapus && (
            <form action={hapusAction} className="space-y-2.5">
              <input type="hidden" name="id" value={izin.id} />
              <p className="text-sm text-clay font-medium">
                Yakin ingin menghapus pengajuan ini? Pengajuan akan disembunyikan dari daftar aktif.
              </p>
              <textarea
                name="alasan"
                rows={2}
                required
                placeholder="Alasan penghapusan"
                className="w-full rounded-md border border-line bg-paper px-3 py-2 text-sm resize-none"
              />
              {hapusState.error && <p className="text-sm text-clay">{hapusState.error}</p>}
              <div className="flex gap-3">
                <button
                  disabled={hapusPending}
                  className="rounded-md bg-clay px-3.5 py-1.5 text-sm font-medium text-paper-raised disabled:opacity-60"
                >
                  {hapusPending ? "Menghapus..." : "Hapus dari daftar"}
                </button>
                <button type="button" onClick={() => setShowHapus(false)} className="text-sm text-ink-soft">
                  Batal
                </button>
              </div>
            </form>
          )}
        </div>
      )}
    </li>
  );
}
