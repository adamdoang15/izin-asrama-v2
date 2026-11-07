import { redis } from "@/lib/ratelimit";
import { normalizeGelaraName } from "./daily-activity-ingestion";

export type TingkatPelanggaran = "SEDANG" | "BERAT" | "SANGAT_BERAT";

export interface TrackRecordItem {
  id: string;
  tanggal: string;
  kodeGelara: string;
  namaGelara: string;
  pelanggaran: string;
  klasifikasi?: string;
  penanganan: string;
  petugas?: string;
  tingkat: TingkatPelanggaran;
}

export interface GelaraTrackSummary {
  namaGelara: string;
  kodeGelara: string;
  totalKasus: number;
  sedang: number;
  berat: number;
  sangatBerat: number;
  spTerakhir?: string;
}

export interface TrackRecordDataResult {
  items: TrackRecordItem[];
  gelaraSummaries: GelaraTrackSummary[];
  metrics: {
    totalKasus: number;
    totalSedang: number;
    totalBerat: number;
    totalSangatBerat: number;
    totalGelaraTercatat: number;
  };
  lastUpdated: string;
}

const DEFAULT_SHEET_ID = "1VFEXehwKJ0WzzBj_aAkaoACFEJMGCtfvRulFnYuTvtc";
const DEFAULT_GID = "358581906";
const CACHE_TTL_MS = 15 * 60 * 1000; // 15 menit
const REDIS_CACHE_TTL_SEC = 15 * 60;
const REDIS_KEY = "cache:track_record:all_items_v2";

interface MemoryCache {
  timestamp: number;
  data: TrackRecordItem[];
}

let memoryCache: MemoryCache | null = null;

export async function clearTrackRecordCache(): Promise<void> {
  memoryCache = null;
  if (redis) {
    try {
      await redis.del("cache:track_record:all_items");
      await redis.del(REDIS_KEY);
    } catch (e) {
      console.warn("[Redis] clear track record cache failed:", e);
    }
  }
}

function parseCsvLine(line: string): string[] {
  const result: string[] = [];
  let inQuotes = false;
  let current = "";

  for (let i = 0; i < line.length; i++) {
    const char = line[i];
    if (char === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (char === "," && !inQuotes) {
      result.push(current);
      current = "";
    } else {
      current += char;
    }
  }
  result.push(current);
  return result;
}

/**
 * Fetch and parse raw track records from CTY Google Sheet
 */
export async function getRawTrackRecords(forceRefresh = false): Promise<TrackRecordItem[]> {
  const now = Date.now();
  if (!forceRefresh && memoryCache && now - memoryCache.timestamp < CACHE_TTL_MS) {
    return memoryCache.data;
  }

  if (!forceRefresh && redis) {
    try {
      const cached = await redis.get<TrackRecordItem[]>(REDIS_KEY);
      if (cached && Array.isArray(cached)) {
        memoryCache = { timestamp: now, data: cached };
        return cached;
      }
    } catch (e) {
      console.warn("[Redis] track_record cache get failed:", e);
    }
  }

  const sheetId = process.env.TRACK_RECORD_SHEET_ID || DEFAULT_SHEET_ID;
  const gid = process.env.TRACK_RECORD_GID || DEFAULT_GID;
  const url = `https://docs.google.com/spreadsheets/d/${sheetId}/gviz/tq?tqx=out:csv&gid=${gid}`;

  try {
    const res = await fetch(url, { cache: "no-store" });
    if (!res.ok) {
      console.warn("[TrackRecord] Fetch spreadsheet failed:", res.status);
      return memoryCache?.data || [];
    }

    const csvText = await res.text();
    const lines = csvText.split(/\r?\n/).filter(Boolean);
    const parsedItems: TrackRecordItem[] = [];
    const seenItemKeys = new Set<string>();

    for (let i = 1; i < lines.length; i++) {
      const row = parseCsvLine(lines[i]);

      // 1. Sedang: Col 8..13
      const namaSedang = row[11]?.trim();
      const pelSedang = row[12]?.trim();
      if (namaSedang && pelSedang && namaSedang.toUpperCase() !== "NAMA") {
        const normNama = normalizeGelaraName(namaSedang);
        const tgl = row[9]?.trim() || "";
        const itemKey = `SEDANG|${normNama}|${tgl}|${pelSedang}`;
        if (!seenItemKeys.has(itemKey)) {
          seenItemKeys.add(itemKey);
          parsedItems.push({
            id: `s-${i}`,
            tanggal: tgl,
            kodeGelara: row[10]?.trim() || "",
            namaGelara: normNama,
            pelanggaran: pelSedang,
            penanganan: row[13]?.trim() || "Konseling",
            tingkat: "SEDANG",
          });
        }
      }

      // 2. Berat: Col 15..22
      const namaBerat = row[18]?.trim();
      const pelBerat = row[19]?.trim();
      if (namaBerat && pelBerat && namaBerat.toUpperCase() !== "NAMA") {
        const normNama = normalizeGelaraName(namaBerat);
        const tgl = row[16]?.trim() || "";
        const itemKey = `BERAT|${normNama}|${tgl}|${pelBerat}`;
        if (!seenItemKeys.has(itemKey)) {
          seenItemKeys.add(itemKey);
          parsedItems.push({
            id: `b-${i}`,
            tanggal: tgl,
            kodeGelara: row[17]?.trim() || "",
            namaGelara: normNama,
            pelanggaran: pelBerat,
            klasifikasi: row[20]?.trim() || undefined,
            penanganan: row[21]?.trim() || "Peringatan",
            petugas: row[22]?.trim() || undefined,
            tingkat: "BERAT",
          });
        }
      }

      // 3. Sangat Berat: Col 24..31
      const namaSangatBerat = row[27]?.trim();
      const pelSangatBerat = row[28]?.trim();
      if (namaSangatBerat && pelSangatBerat && namaSangatBerat.toUpperCase() !== "NAMA") {
        const normNama = normalizeGelaraName(namaSangatBerat);
        const tgl = row[25]?.trim() || "";
        const itemKey = `SANGAT_BERAT|${normNama}|${tgl}|${pelSangatBerat}`;
        if (!seenItemKeys.has(itemKey)) {
          seenItemKeys.add(itemKey);
          parsedItems.push({
            id: `sb-${i}`,
            tanggal: tgl,
            kodeGelara: row[26]?.trim() || "",
            namaGelara: normNama,
            pelanggaran: pelSangatBerat,
            klasifikasi: row[29]?.trim() || undefined,
            penanganan: row[30]?.trim() || "Sidang Yayasan",
            petugas: row[31]?.trim() || undefined,
            tingkat: "SANGAT_BERAT",
          });
        }
      }
    }

    if (parsedItems.length > 0) {
      memoryCache = { timestamp: now, data: parsedItems };
      if (redis) {
        redis.set(REDIS_KEY, parsedItems, { ex: REDIS_CACHE_TTL_SEC }).catch(() => {});
      }
      return parsedItems;
    }
  } catch (err) {
    console.error("[TrackRecord] Error fetching spreadsheet:", err);
  }

  return memoryCache?.data || [];
}

function detectSpLevel(penanganan: string): string | undefined {
  const upper = penanganan.toUpperCase();
  if (upper.includes("SP3") || upper.includes("SP 3")) return "SP3";
  if (upper.includes("SP2") || upper.includes("SP 2")) return "SP2";
  if (upper.includes("SP1") || upper.includes("SP 1")) return "SP1";
  if (upper.includes("SIDANG")) return "Sidang";
  return undefined;
}

/**
 * Pengurus View: Returns all aggregated data across all gelara
 */
export async function getAllTrackRecords(forceRefresh = false): Promise<TrackRecordDataResult> {
  const items = await getRawTrackRecords(forceRefresh);

  const gelaraMap = new Map<string, {
    items: TrackRecordItem[];
    kodeGelara: string;
  }>();

  for (const item of items) {
    const existing = gelaraMap.get(item.namaGelara);
    if (existing) {
      existing.items.push(item);
      if (!existing.kodeGelara && item.kodeGelara) existing.kodeGelara = item.kodeGelara;
    } else {
      gelaraMap.set(item.namaGelara, {
        items: [item],
        kodeGelara: item.kodeGelara,
      });
    }
  }

  const gelaraSummaries: GelaraTrackSummary[] = [];

  for (const [namaGelara, val] of gelaraMap.entries()) {
    const sedang = val.items.filter((x) => x.tingkat === "SEDANG").length;
    const berat = val.items.filter((x) => x.tingkat === "BERAT").length;
    const sangatBerat = val.items.filter((x) => x.tingkat === "SANGAT_BERAT").length;

    // Deteksi SP tertinggi
    let highestSp: string | undefined = undefined;
    for (const it of val.items) {
      const sp = detectSpLevel(it.penanganan);
      if (sp === "SP3") { highestSp = "SP3"; break; }
      if (sp === "SP2" && highestSp !== "SP3") highestSp = "SP2";
      if (sp === "SP1" && !highestSp) highestSp = "SP1";
      if (sp === "Sidang" && !highestSp) highestSp = "Sidang";
    }

    gelaraSummaries.push({
      namaGelara,
      kodeGelara: val.kodeGelara,
      totalKasus: val.items.length,
      sedang,
      berat,
      sangatBerat,
      spTerakhir: highestSp,
    });
  }

  // Urutkan berdasarkan kasus berat + sangat berat terbanyak, lalu total kasus
  gelaraSummaries.sort((a, b) => {
    const scoreA = a.sangatBerat * 100 + a.berat * 10 + a.sedang;
    const scoreB = b.sangatBerat * 100 + b.berat * 10 + b.sedang;
    return scoreB - scoreA;
  });

  const totalSedang = items.filter((x) => x.tingkat === "SEDANG").length;
  const totalBerat = items.filter((x) => x.tingkat === "BERAT").length;
  const totalSangatBerat = items.filter((x) => x.tingkat === "SANGAT_BERAT").length;

  return {
    items,
    gelaraSummaries,
    metrics: {
      totalKasus: items.length,
      totalSedang,
      totalBerat,
      totalSangatBerat,
      totalGelaraTercatat: gelaraSummaries.length,
    },
    lastUpdated: new Date().toISOString(),
  };
}


