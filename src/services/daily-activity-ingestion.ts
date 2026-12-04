import { jakartaDateParts } from "@/lib/format";
import { redis } from "@/lib/ratelimit";
import { generateSampleData } from "./daily-activity-sample";

/**
 * Daily Activity Ingestion Adapter
 *
 * Bertanggung jawab khusus untuk intake data aktivitas harian:
 * 1. Auto-discovery nama sheet dari Google Sheets HTML view
 * 2. Fetching & parsing data CSV dari Google Sheets atau endpoint eksternal
 * 3. In-memory caching untuk mengurangi network calls
 * 4. Fallback ke synthetic sample data realistis saat offline / development
 */

export const ACTIVITY_SHEETS = [
  "BANGUN TIDUR",
  "MANDI PAGI",
  "SHOLAT SUBUH",
  "PENGAMBILAN HP",
  "TC",
  "PIKET",
  "MAKAN PAGI",
  "OLAHRAGA",
  "BERANGKAT SEKOLAH",
  "SHOLAT DZUHUR",
  "SHOLAT ASHAR",
  "PENGAJIAN MINGGU",
  "PULANG SEKOLAH",
  "MANDI SORE",
  "SHOLAT MAGHRIB",
  "SHOLAT ISYA",
  "MAKAN MALAM",
  "NONTON BARENG",
  "ZOOM VICON",
  "KOORDINASI BULANAN",
  "KBM",
  "APEL MALAM",
  "PENGUMPULAN HP",
  "OPSIH",
] as const;

export const SHOLAT_SHEETS = [
  "SHOLAT SUBUH",
  "SHOLAT DZUHUR",
  "SHOLAT ASHAR",
  "SHOLAT MAGHRIB",
  "SHOLAT ISYA",
] as const;

export type ActivityStatus = "H" | "S" | "T" | "I" | "A";

export interface NormalizedActivityRecord {
  tanggal: string; // YYYY-MM-DD
  namaGelara: string;
  aktivitas: string;
  status: ActivityStatus;
}

// In-memory cache untuk records
interface CacheEntry {
  timestamp: number;
  data: NormalizedActivityRecord[];
  sourceType: "google-sheet" | "excel" | "sample";
  sheetNames: string[];
}

const memoryCacheMap: Record<string, CacheEntry> = {};
const CACHE_TTL_MS = 60 * 1000; // 1 menit cache

// Cache untuk hasil auto-discovery nama sheet
interface SheetDiscoveryCache {
  timestamp: number;
  sheetNames: string[];
}

const sheetDiscoveryCacheMap: Record<string, SheetDiscoveryCache> = {};
const DISCOVERY_CACHE_TTL_MS = 60 * 1000; // 1 menit cache
const REDIS_CACHE_TTL_SECONDS = 60; // 1 menit cache (60 detik)

/**
 * Normalisasi nama gelara untuk konsistensi pencocokan antar-sheet.
 */
export function normalizeGelaraName(rawName: string): string {
  return rawName
    .normalize("NFC")
    .replace(/[\s\u00A0\u200B\u200C\u200D\uFEFF]+/g, " ")
    .replace(/[\x00-\x1F\x7F]/g, "")
    .trim()
    .toLowerCase()
    .split(" ")
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}

/**
 * Auto-discover nama sheet dari Google Sheets htmlview.
 */
async function discoverSheetNames(sheetId: string): Promise<string[]> {
  const now = Date.now();
  const cachedDiscovery = sheetDiscoveryCacheMap[sheetId];
  if (cachedDiscovery && now - cachedDiscovery.timestamp < DISCOVERY_CACHE_TTL_MS) {
    return cachedDiscovery.sheetNames;
  }

  try {
    const url = `https://docs.google.com/spreadsheets/d/${sheetId}/htmlview`;
    const res = await fetch(url, { cache: "no-store" });
    if (!res.ok) {
      console.warn(`[SheetDiscovery] htmlview fetch failed: ${res.status}`);
      return [];
    }

    const html = await res.text();
    const names: string[] = [];

    const pattern0 = /items\.push\({\s*name:\s*["']([^"']+)["']/gi;
    let m: RegExpExecArray | null;
    while ((m = pattern0.exec(html)) !== null) {
      const name = m[1].trim();
      if (name && !names.includes(name) && name.toUpperCase() !== "REKAP") {
        names.push(name);
      }
    }

    if (names.length === 0) {
      const patternScript = /\{name:\s*["']([^"']+)["']/gi;
      while ((m = patternScript.exec(html)) !== null) {
        const name = m[1].trim();
        if (name && !names.includes(name) && name.toUpperCase() !== "REKAP") {
          names.push(name);
        }
      }
    }

    if (names.length === 0) {
      const pattern1 = /<li[^>]*id=["']sheet-button-[^"']*["'][^>]*>([^<]+)<\/li>/gi;
      while ((m = pattern1.exec(html)) !== null) {
        const name = m[1].trim();
        if (name && !names.includes(name) && name.toUpperCase() !== "REKAP") {
          names.push(name);
        }
      }
    }

    if (names.length === 0) {
      const pattern2 = /data-name=["']([^"']+)["']/gi;
      while ((m = pattern2.exec(html)) !== null) {
        const name = m[1].trim();
        if (name && !names.includes(name) && name.toUpperCase() !== "REKAP") {
          names.push(name);
        }
      }
    }

    if (names.length === 0) {
      const pattern3 = /class=["'][^"']*goog-tab[^"']*["'][^>]*>([^<]+)</gi;
      while ((m = pattern3.exec(html)) !== null) {
        const name = m[1].trim();
        if (name && name.length > 0 && name.length < 100 && !names.includes(name) && name.toUpperCase() !== "REKAP") {
          names.push(name);
        }
      }
    }

    if (names.length > 0) {
      sheetDiscoveryCacheMap[sheetId] = { timestamp: now, sheetNames: names };
      return names;
    }

    return [];
  } catch (err) {
    console.warn("[SheetDiscovery] Gagal fetch htmlview:", err);
    return [];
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

function parseCsvRows(csvText: string, activityName: string, year = 2026, month = 9): NormalizedActivityRecord[] {
  const lines = csvText.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length < 2) return [];

  const records: NormalizedActivityRecord[] = [];
  let nameColIdx = 2;
  const dateColMap: { colIdx: number; dateIso: string }[] = [];

  const row0 = parseCsvLine(lines[0]);
  const row1 = lines.length > 1 ? parseCsvLine(lines[1]) : [];

  for (let i = 0; i < row0.length; i++) {
    const cell = row0[i].trim().toUpperCase();
    if (cell === "NAMA" || cell === "NAMA GELARA" || cell === "NAMA SANTRI") {
      nameColIdx = i;
      break;
    }
  }

  const headerToInspect = row1.length > 0 && row1.some((c) => /^[0-9]{1,2}$/.test(c.trim())) ? row1 : row0;
  const startDataRow = headerToInspect === row1 ? 2 : 1;

  for (let i = 0; i < headerToInspect.length; i++) {
    const cell = headerToInspect[i].trim();
    const dayNum = parseInt(cell, 10);
    if (!isNaN(dayNum) && dayNum >= 1 && dayNum <= 31 && String(dayNum) === cell) {
      const dateIso = `${year}-${String(month).padStart(2, "0")}-${String(dayNum).padStart(2, "0")}`;
      dateColMap.push({ colIdx: i, dateIso });
    }
  }

  const dataRows: { gelaraName: string; cells: string[] }[] = [];
  const activeCols = new Set<number>();

  for (let r = startDataRow; r < lines.length; r++) {
    const rowCells = parseCsvLine(lines[r]);
    const rawName = rowCells[nameColIdx]?.trim();
    const upperName = rawName?.toUpperCase();
    if (
      !rawName ||
      ["TOTAL", "REKAP", "NAMA", "NO", "CATATAN", "KETERANGAN", "NOTE", "NOTES", "JUMLAH"].includes(upperName)
    ) {
      continue;
    }

    const gelaraName = normalizeGelaraName(rawName);
    dataRows.push({ gelaraName, cells: rowCells });

    for (const { colIdx } of dateColMap) {
      const rawStatus = rowCells[colIdx]?.trim().toUpperCase();
      if (rawStatus && ["H", "S", "T", "I", "A"].includes(rawStatus)) {
        activeCols.add(colIdx);
      }
    }
  }

  for (const { gelaraName, cells } of dataRows) {
    for (const { colIdx, dateIso } of dateColMap) {
      if (!activeCols.has(colIdx)) continue;
      const rawStatus = cells[colIdx]?.trim().toUpperCase();
      const status: ActivityStatus = (rawStatus && ["H", "S", "T", "I", "A"].includes(rawStatus))
        ? (rawStatus as ActivityStatus)
        : "H";

      records.push({
        tanggal: dateIso,
        namaGelara: gelaraName,
        aktivitas: activityName,
        status,
      });
    }
  }

  return records;
}

export function getConfiguredSheetMap(): Record<string, string> {
  const jsonStr = process.env.DAILY_ACTIVITY_SHEETS;
  if (jsonStr) {
    try {
      const parsed = JSON.parse(jsonStr);
      if (typeof parsed === "object" && parsed !== null) {
        return parsed as Record<string, string>;
      }
    } catch (e) {
      console.warn("[SheetConfig] Gagal parse DAILY_ACTIVITY_SHEETS JSON:", e);
    }
  }

  const fallbackSheetId = process.env.DAILY_ACTIVITY_SHEET_ID;
  const activePeriod = getActiveYearAndMonth();
  if (fallbackSheetId) {
    return { [activePeriod.monthId]: fallbackSheetId };
  }

  return {};
}

export function getActiveYearAndMonth(): { year: number; month: number; monthId: string } {
  const envMonthId = process.env.DAILY_ACTIVITY_MONTH_ID;
  if (envMonthId && /^\d{4}-\d{2}$/.test(envMonthId)) {
    const [y, m] = envMonthId.split("-").map((s) => parseInt(s, 10));
    return { year: y, month: m, monthId: envMonthId };
  }

  const envYear = process.env.DAILY_ACTIVITY_YEAR ? parseInt(process.env.DAILY_ACTIVITY_YEAR, 10) : null;
  const envMonth = process.env.DAILY_ACTIVITY_MONTH ? parseInt(process.env.DAILY_ACTIVITY_MONTH, 10) : null;
  if (envYear && envMonth) {
    const monthId = `${envYear}-${String(envMonth).padStart(2, "0")}`;
    return { year: envYear, month: envMonth, monthId };
  }

  const { year, month } = jakartaDateParts();
  return { year, month, monthId: `${year}-${String(month).padStart(2, "0")}` };
}

/**
 * Fetch all raw activity records from configured source or sample fallback
 */
export async function getRawDailyActivityRecords(targetMonthId?: string): Promise<{
  records: NormalizedActivityRecord[];
  sourceType: "google-sheet" | "excel" | "sample";
  sheetNames: string[];
}> {
  const now = Date.now();
  const cacheKey = targetMonthId || "default";
  const cached = memoryCacheMap[cacheKey];
  if (cached && now - cached.timestamp < CACHE_TTL_MS) {
    return { records: cached.data, sourceType: cached.sourceType, sheetNames: cached.sheetNames };
  }

  const redisKey = `cache:daily_activity:${cacheKey}`;
  if (redis) {
    try {
      const redisCached = await redis.get<{
        records: NormalizedActivityRecord[];
        sourceType: "google-sheet" | "excel" | "sample";
        sheetNames: string[];
      }>(redisKey);
      if (redisCached && Array.isArray(redisCached.records)) {
        memoryCacheMap[cacheKey] = {
          timestamp: now,
          data: redisCached.records,
          sourceType: redisCached.sourceType,
          sheetNames: redisCached.sheetNames,
        };
        return redisCached;
      }
    } catch (err) {
      console.warn("[Redis] daily_activity cache get failed:", err);
    }
  }

  const sheetUrl = process.env.DAILY_ACTIVITY_SHEET_URL;
  const sheetMap = getConfiguredSheetMap();

  let activePeriod = getActiveYearAndMonth();
  if (targetMonthId && /^\d{4}-\d{2}$/.test(targetMonthId)) {
    const [y, m] = targetMonthId.split("-").map((s) => parseInt(s, 10));
    activePeriod = { year: y, month: m, monthId: targetMonthId };
  }

  const sheetId = sheetMap[activePeriod.monthId] || process.env.DAILY_ACTIVITY_SHEET_ID;
  const apiKey = process.env.GOOGLE_API_KEY;

  // 1. Google Sheets API via Key
  if (sheetId && apiKey) {
    try {
      let sheetsToFetch: string[] = await discoverSheetNames(sheetId);
      if (sheetsToFetch.length === 0) {
        sheetsToFetch = [...ACTIVITY_SHEETS];
      }

      const records: NormalizedActivityRecord[] = [];
      const fetchPromises = sheetsToFetch.map(async (sheetName) => {
        const url = `https://sheets.googleapis.com/v4/spreadsheets/${sheetId}/values/${encodeURIComponent(sheetName)}?key=${apiKey}`;
        const res = await fetch(url, { cache: "no-store" });
        if (!res.ok) return [];
        const json = await res.json();
        const rows: string[][] = json.values || [];
        if (rows.length < 2) return [];

        const sheetRecords: NormalizedActivityRecord[] = [];
        const headers = rows[0];
        let nameIdx = headers.findIndex((h) => /nama/i.test(h));
        if (nameIdx === -1) nameIdx = 1;

        const dateCols: { colIdx: number; dateIso: string }[] = [];
        for (let i = 0; i < headers.length; i++) {
          const dayNum = parseInt(String(headers[i]).replace(/[^0-9]/g, ""), 10);
          if (!isNaN(dayNum) && dayNum >= 1 && dayNum <= 31) {
            dateCols.push({
              colIdx: i,
              dateIso: `${activePeriod.year}-${String(activePeriod.month).padStart(2, "0")}-${String(dayNum).padStart(2, "0")}`,
            });
          }
        }

        const activeCols = new Set<number>();
        const validRows: { gelaraName: string; row: string[] }[] = [];

        for (let r = 1; r < rows.length; r++) {
          const row = rows[r];
          const rawName = row[nameIdx];
          const upperName = rawName?.trim().toUpperCase();
          if (!rawName || ["TOTAL", "REKAP", "NAMA", "NO", "CATATAN", "KETERANGAN", "NOTE", "NOTES", "JUMLAH"].includes(upperName)) continue;
          const gelaraName = normalizeGelaraName(rawName);
          validRows.push({ gelaraName, row });

          for (const { colIdx } of dateCols) {
            const rawStatus = row[colIdx]?.trim().toUpperCase();
            if (rawStatus && ["H", "S", "T", "I", "A"].includes(rawStatus)) {
              activeCols.add(colIdx);
            }
          }
        }

        for (const { gelaraName, row } of validRows) {
          for (const { colIdx, dateIso } of dateCols) {
            if (!activeCols.has(colIdx)) continue;
            const rawStatus = row[colIdx]?.trim().toUpperCase();
            const status: ActivityStatus = (rawStatus && ["H", "S", "T", "I", "A"].includes(rawStatus))
              ? (rawStatus as ActivityStatus)
              : "H";

            sheetRecords.push({
              tanggal: dateIso,
              namaGelara: gelaraName,
              aktivitas: sheetName,
              status,
            });
          }
        }
        return sheetRecords;
      });

      const results = await Promise.all(fetchPromises);
      for (const sheetRes of results) {
        records.push(...sheetRes);
      }

      if (records.length > 0) {
        memoryCacheMap[cacheKey] = { timestamp: now, data: records, sourceType: "google-sheet", sheetNames: sheetsToFetch };
        if (redis) {
          redis.set(redisKey, { records, sourceType: "google-sheet", sheetNames: sheetsToFetch }, { ex: REDIS_CACHE_TTL_SECONDS }).catch(() => {});
        }
        return { records, sourceType: "google-sheet", sheetNames: sheetsToFetch };
      }
    } catch (err) {
      console.warn("Google Sheets API fetch failed, falling back to sample data:", err);
    }
  }

  // 2. Google Sheets Published CSV via Sheet ID
  if (sheetId && !apiKey) {
    try {
      let sheetsToFetch: string[] = await discoverSheetNames(sheetId);
      if (sheetsToFetch.length === 0) {
        sheetsToFetch = [...ACTIVITY_SHEETS];
      }

      const records: NormalizedActivityRecord[] = [];
      const fetchPromises = sheetsToFetch.map(async (sheetName) => {
        const url = `https://docs.google.com/spreadsheets/d/${sheetId}/gviz/tq?tqx=out:csv&sheet=${encodeURIComponent(sheetName)}`;
        const res = await fetch(url, { cache: "no-store" });
        if (!res.ok) return [];
        const csvText = await res.text();
        return parseCsvRows(csvText, sheetName, activePeriod.year, activePeriod.month);
      });

      const results = await Promise.all(fetchPromises);
      for (const sheetRes of results) {
        records.push(...sheetRes);
      }

      if (records.length > 0) {
        memoryCacheMap[cacheKey] = { timestamp: now, data: records, sourceType: "google-sheet", sheetNames: sheetsToFetch };
        if (redis) {
          redis.set(redisKey, { records, sourceType: "google-sheet", sheetNames: sheetsToFetch }, { ex: REDIS_CACHE_TTL_SECONDS }).catch(() => {});
        }
        return { records, sourceType: "google-sheet", sheetNames: sheetsToFetch };
      }
    } catch (err) {
      console.warn("Google Sheets CSV fetch failed, falling back to sample data:", err);
    }
  }

  // 3. Custom endpoint URL
  if (sheetUrl) {
    try {
      const res = await fetch(sheetUrl, { cache: "no-store" });
      if (res.ok) {
        const json = await res.json();
        if (Array.isArray(json) && json.length > 0) {
          const discovered = Array.from(new Set(json.map((r: { aktivitas?: string }) => r.aktivitas).filter(Boolean))) as string[];
          memoryCacheMap[cacheKey] = { timestamp: now, data: json, sourceType: "google-sheet", sheetNames: discovered };
          if (redis) {
            redis.set(redisKey, { records: json, sourceType: "google-sheet", sheetNames: discovered }, { ex: REDIS_CACHE_TTL_SECONDS }).catch(() => {});
          }
          return { records: json, sourceType: "google-sheet", sheetNames: discovered };
        }
      }
    } catch (err) {
      console.warn("Custom Sheet URL fetch failed, falling back to sample data:", err);
    }
  }

  // Jika sumber sheet sudah dikonfigurasi namun datanya masih kosong, kembalikan kosong (jangan fallback ke sample)
  if (sheetId || sheetUrl) {
    return { records: [], sourceType: "google-sheet", sheetNames: [] };
  }

  // 4. Default Sample Data Fallback (hanya jika belum ada konfigurasi sheet sama sekali)
  const sampleRecords = generateSampleData(ACTIVITY_SHEETS);
  const sampleSheets = [...ACTIVITY_SHEETS];
  memoryCacheMap[cacheKey] = { timestamp: now, data: sampleRecords, sourceType: "sample", sheetNames: sampleSheets };
  return { records: sampleRecords, sourceType: "sample", sheetNames: sampleSheets };
}
