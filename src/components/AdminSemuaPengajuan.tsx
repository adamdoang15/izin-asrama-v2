"use client";

import { useState, useRef, useEffect, useCallback } from "react";
import AdminIzinRow from "@/components/AdminIzinRow";
import { SearchIcon } from "@/components/icons";
import type { IzinWithSantri } from "@/lib/types";

interface AdminSemuaPengajuanProps {
  initialRows: IzinWithSantri[];
  initialTotal: number;
  initialPage: number;
  initialStatus?: string;
  initialQ?: string;
  pageSize?: number;
}

const STATUS_OPTIONS: { value: string; label: string }[] = [
  { value: "", label: "Semua Status" },
  { value: "MENUNGGU", label: "Menunggu" },
  { value: "PERLU_REVISI", label: "Perlu Revisi" },
  { value: "DISETUJUI", label: "Disetujui" },
  { value: "SEDANG_KELUAR", label: "Sedang Keluar" },
  { value: "SUDAH_KEMBALI", label: "Sudah Kembali" },
  { value: "DITOLAK", label: "Ditolak" },
  { value: "DIHAPUS", label: "Dihapus" },
];

export default function AdminSemuaPengajuan({
  initialRows,
  initialTotal,
  initialPage,
  initialStatus = "",
  initialQ = "",
  pageSize = 20,
}: AdminSemuaPengajuanProps) {
  const [rows, setRows] = useState<IzinWithSantri[]>(initialRows);
  const [total, setTotal] = useState<number>(initialTotal);
  const [page, setPage] = useState<number>(initialPage);
  
  // Form input states (not applied until Filter is clicked)
  const [q, setQ] = useState<string>(initialQ);
  const [status, setStatus] = useState<string>(initialStatus);

  // Active filter states currently applied to the table
  const [appliedQ, setAppliedQ] = useState<string>(initialQ);
  const [appliedStatus, setAppliedStatus] = useState<string>(initialStatus);

  const [isLoading, setIsLoading] = useState<boolean>(false);

  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  // In-memory cache for instant 0ms response on repeated queries
  const cacheRef = useRef<Map<string, { rows: IzinWithSantri[]; total: number }>>(new Map());
  const abortControllerRef = useRef<AbortController | null>(null);
  const containerRef = useRef<HTMLElement | null>(null);

  // Seed initial SSR data into cache
  useEffect(() => {
    const key = `${initialPage}|${initialStatus}|${initialQ}`;
    cacheRef.current.set(key, { rows: initialRows, total: initialTotal });
  }, [initialPage, initialStatus, initialQ, initialRows, initialTotal]);

  const updateUrl = useCallback((targetPage: number, targetStatus: string, targetQ: string) => {
    const params = new URLSearchParams();
    if (targetPage > 1) params.set("page", String(targetPage));
    if (targetStatus) params.set("status", targetStatus);
    if (targetQ.trim()) params.set("q", targetQ.trim());
    const queryString = params.toString();
    const newUrl = queryString ? `/beranda?${queryString}` : "/beranda";
    window.history.replaceState({ path: newUrl }, "", newUrl);
  }, []);

  const fetchData = useCallback(
    async (
      targetPage: number,
      targetStatus: string,
      targetQ: string,
      options: { skipCache?: boolean; background?: boolean } = {}
    ) => {
      const cacheKey = `${targetPage}|${targetStatus}|${targetQ.trim()}`;

      // 1. Check in-memory cache first for instant 0ms response
      if (!options.skipCache && cacheRef.current.has(cacheKey)) {
        const cached = cacheRef.current.get(cacheKey)!;
        setRows(cached.rows);
        setTotal(cached.total);
        setPage(targetPage);
        updateUrl(targetPage, targetStatus, targetQ);
        return;
      }

      // 2. Abort previous pending fetch
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }
      abortControllerRef.current = new AbortController();

      if (!options.background) {
        setIsLoading(true);
      }

      try {
        const params = new URLSearchParams();
        params.set("page", String(targetPage));
        params.set("pageSize", String(pageSize));
        if (targetStatus) params.set("status", targetStatus);
        if (targetQ.trim()) params.set("q", targetQ.trim());

        const res = await fetch(`/api/admin/izin?${params.toString()}`, {
          signal: abortControllerRef.current.signal,
          headers: { Accept: "application/json" },
        });

        if (!res.ok) {
          throw new Error("Gagal mengambil data dari server");
        }

        const data: { rows: IzinWithSantri[]; total: number; totalPages: number; page: number } = await res.json();

        cacheRef.current.set(cacheKey, { rows: data.rows, total: data.total });
        setRows(data.rows);
        setTotal(data.total);
        setPage(data.page);
        updateUrl(data.page, targetStatus, targetQ);
      } catch (err: unknown) {
        if (err instanceof DOMException && err.name === "AbortError") {
          return;
        }
        console.error("[AdminSemuaPengajuan] Error fetching data:", err);
      } finally {
        if (!options.background) {
          setIsLoading(false);
        }
      }
    },
    [pageSize, updateUrl]
  );

  // Manual submit: only filters when Filter button is clicked or Enter is pressed
  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setAppliedQ(q);
    setAppliedStatus(status);
    fetchData(1, status, q);
  };

  const handleReset = () => {
    setQ("");
    setStatus("");
    setAppliedQ("");
    setAppliedStatus("");
    fetchData(1, "", "");
  };

  const handlePageChange = (newPage: number) => {
    if (newPage < 1 || newPage > totalPages || newPage === page || isLoading) return;
    fetchData(newPage, appliedStatus, appliedQ);
    if (containerRef.current) {
      containerRef.current.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  };

  const handleActionSuccess = useCallback(() => {
    cacheRef.current.clear();
    fetchData(page, appliedStatus, appliedQ, { skipCache: true, background: true });
  }, [fetchData, page, appliedStatus, appliedQ]);

  // Handle browser Back / Forward history navigation without reload
  useEffect(() => {
    const handlePopState = () => {
      const p = new URLSearchParams(window.location.search);
      const targetPage = Math.max(1, Number(p.get("page") ?? "1") || 1);
      const targetStatus = p.get("status") ?? "";
      const targetQ = p.get("q") ?? "";
      setQ(targetQ);
      setStatus(targetStatus);
      setAppliedQ(targetQ);
      setAppliedStatus(targetStatus);
      fetchData(targetPage, targetStatus, targetQ);
    };

    window.addEventListener("popstate", handlePopState);
    return () => {
      window.removeEventListener("popstate", handlePopState);
      if (abortControllerRef.current) abortControllerRef.current.abort();
    };
  }, [fetchData]);

  const hasActiveFilters = Boolean(appliedQ.trim() || appliedStatus || q.trim() || status);

  return (
    <section ref={containerRef} className="glass-panel p-8 md:p-10 shadow-sm relative">
      {/* Header with Title and Dynamic Count */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-8 border-b border-line/50 pb-6">
        <div>
          <h2 className="text-[10px] font-bold uppercase tracking-widest text-ink-soft mb-1">Database</h2>
          <h2 className="text-3xl font-bold tracking-tight text-ink">Semua Pengajuan</h2>
        </div>
        <div className="flex items-center gap-3 shrink-0">
          {isLoading && (
            <span className="flex items-center gap-1.5 text-xs font-semibold text-teal animate-pulse">
              <svg className="animate-spin h-3.5 w-3.5 text-teal" viewBox="0 0 24 24" fill="none">
                <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z" />
              </svg>
              <span>Memperbarui...</span>
            </span>
          )}
          <span className="inline-flex items-center rounded-full bg-ink px-4 py-2 text-xs font-bold uppercase tracking-widest text-paper-raised shadow-sm transition-all">
            {total} Data
          </span>
        </div>
      </div>

      {/* Filter and Search Bar: Only filters on button click/submit */}
      <form
        onSubmit={handleSubmit}
        className="bg-paper-raised/40 dark:bg-ink/5 p-5 rounded-2xl border border-line/50 grid grid-cols-1 sm:grid-cols-[1fr_180px_auto] gap-3 mb-8 backdrop-blur-md shadow-sm"
      >
        {/* Search Input (No automatic debounce filter) */}
        <div className="relative flex items-center">
          <SearchIcon className="pointer-events-none absolute left-4 h-4 w-4 text-ink-soft" />
          <input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Cari nama gelara..."
            className="w-full rounded-xl border border-ink/10 dark:border-line bg-paper-raised dark:bg-ink/10 pl-11 pr-10 py-3 text-sm font-medium text-ink outline-none focus:border-ink dark:focus:border-teal focus:ring-1 focus:ring-ink dark:focus:ring-teal/50 transition-all placeholder:text-ink-soft/50"
          />
          {q && (
            <button
              type="button"
              onClick={() => setQ("")}
              title="Hapus ketikan"
              className="absolute right-3 h-6 w-6 rounded-full flex items-center justify-center text-ink-soft hover:text-ink hover:bg-ink/5 transition-colors cursor-pointer"
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" className="h-3.5 w-3.5">
                <path d="M18 6 6 18M6 6l12 12" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </button>
          )}
        </div>

        {/* Status Dropdown Filter (Changes value, doesn't auto-fetch) */}
        <select
          value={status}
          onChange={(e) => setStatus(e.target.value)}
          className="rounded-xl border border-ink/10 dark:border-line bg-paper-raised dark:bg-ink/10 px-4 py-3 text-sm font-medium text-ink outline-none focus:border-ink dark:focus:border-teal focus:ring-1 focus:ring-ink dark:focus:ring-teal/50 transition-all cursor-pointer"
        >
          {STATUS_OPTIONS.map((opt) => (
            <option key={opt.value} value={opt.value} className="bg-paper text-ink font-medium">
              {opt.label}
            </option>
          ))}
        </select>

        {/* Filter Button (Triggers fetch without reload) & Reset Button */}
        <div className="flex items-center gap-2">
          <button
            type="submit"
            disabled={isLoading}
            className="w-full sm:w-auto rounded-xl bg-ink px-6 py-3 text-sm font-bold tracking-wide text-paper-raised hover:bg-ink-soft transition-all active:scale-[0.98] shadow-md hover:shadow-lg cursor-pointer disabled:opacity-60"
          >
            {isLoading ? "Memproses..." : "Filter"}
          </button>
          {hasActiveFilters && (
            <button
              type="button"
              onClick={handleReset}
              title="Reset semua filter"
              className="rounded-xl border border-line bg-paper-raised dark:bg-ink/10 px-3.5 py-3 text-sm font-semibold text-ink-soft hover:text-ink hover:bg-paper transition-all cursor-pointer"
            >
              Reset
            </button>
          )}
        </div>
      </form>

      {/* List of Submissions */}
      {rows.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-line/80 bg-paper-raised/30 dark:bg-ink/5 p-12 text-center min-h-[250px] flex flex-col items-center justify-center">
          <p className="text-base font-bold text-ink tracking-tight">Pencarian Kosong</p>
          <p className="text-xs font-medium text-ink-soft mt-2">
            Belum ada data yang cocok dengan filter saat ini.
          </p>
          {hasActiveFilters && (
            <button
              type="button"
              onClick={handleReset}
              className="mt-4 text-xs font-bold text-teal hover:underline cursor-pointer"
            >
              Bersihkan filter pencarian
            </button>
          )}
        </div>
      ) : (
        <ul className={`space-y-4 ${isLoading ? "opacity-60 transition-opacity duration-200" : "transition-opacity duration-200"}`}>
          {rows.map((i) => (
            <AdminIzinRow key={i.id} izin={i} onActionSuccess={handleActionSuccess} />
          ))}
        </ul>
      )}

      {/* Pagination without Reload */}
      <div className="flex items-center justify-between mt-10 pt-6 border-t border-line/50 text-sm font-bold tracking-wide">
        <button
          type="button"
          disabled={page <= 1 || isLoading}
          onClick={() => handlePageChange(page - 1)}
          className={`flex items-center gap-1.5 transition-colors cursor-pointer ${
            page <= 1 || isLoading
              ? "pointer-events-none opacity-30 text-ink"
              : "text-ink hover:text-teal"
          }`}
        >
          ← Prev
        </button>
        <span className="text-[10px] uppercase tracking-widest text-ink bg-white/50 dark:bg-ink/10 px-4 py-2 rounded-full border border-line/50 shadow-xs">
          Hal {page} dari {totalPages}
        </span>
        <button
          type="button"
          disabled={page >= totalPages || isLoading}
          onClick={() => handlePageChange(page + 1)}
          className={`flex items-center gap-1.5 transition-colors cursor-pointer ${
            page >= totalPages || isLoading
              ? "pointer-events-none opacity-30 text-ink"
              : "text-ink hover:text-teal"
          }`}
        >
          Next →
        </button>
      </div>
    </section>
  );
}
