import type { NormalizedActivityRecord, ActivityStatus } from "./daily-activity-ingestion";

export function generateSampleData(sheets: readonly string[]): NormalizedActivityRecord[] {
  const records: NormalizedActivityRecord[] = [];
  const year = 2026;
  const month = 9;
  const daysInMonth = 30;

  const gelaraList = [
    { name: "Adam Abdilah", aRatio: 0.07 },
    { name: "Bakhita Akhtara Khairan", aRatio: 0.035 },
    { name: "Ahmad Fauzan", aRatio: 0.05 },
    { name: "Bilal Hidayat", aRatio: 0.04 },
    { name: "Muhammad Farhan", aRatio: 0.06 },
    { name: "Farras Ramadhan", aRatio: 0.045 },
    { name: "Daffa Pratama", aRatio: 0.08 },
    { name: "Rizky Firmansyah", aRatio: 0.05 },
    { name: "Zaidan Alfarizi", aRatio: 0.03 },
    { name: "Ibnu Sina", aRatio: 0.02 },
    { name: "Rayhan Maulana", aRatio: 0.055 },
    { name: "Naufal Hadi", aRatio: 0.04 },
  ];

  const knownA: Record<string, string[]> = {
    "Adam Abdilah": [
      "2026-09-01|BANGUN TIDUR",
      "2026-09-03|PIKET",
      "2026-09-03|BANGUN TIDUR",
      "2026-09-05|SHOLAT SUBUH",
      "2026-09-08|MANDI PAGI",
      "2026-09-12|APEL MALAM",
      "2026-09-15|KBM",
      "2026-09-19|SHOLAT DZUHUR",
      "2026-09-22|TC",
      "2026-09-23|SHOLAT ISYA",
      "2026-09-24|MAKAN MALAM",
      "2026-09-25|PENGAMBILAN HP",
      "2026-09-27|BERANGKAT SEKOLAH",
      "2026-09-28|SHOLAT MAGHRIB",
      "2026-09-29|SHOLAT ASHAR",
      "2026-09-30|PENGUMPULAN HP",
      "2026-09-21|BANGUN TIDUR",
      "2026-09-26|PIKET",
    ],
    "Bakhita Akhtara Khairan": [
      "2026-09-05|MANDI PAGI",
      "2026-09-11|SHOLAT SUBUH",
      "2026-09-14|TC",
      "2026-09-18|PIKET",
      "2026-09-21|KBM",
      "2026-09-23|APEL MALAM",
      "2026-09-26|SHOLAT MAGHRIB",
      "2026-09-29|BANGUN TIDUR",
      "2026-09-30|MAKAN PAGI",
    ],
  };

  for (const gelara of gelaraList) {
    const knownSet = new Set(knownA[gelara.name] || []);

    for (let day = 1; day <= daysInMonth; day++) {
      const dayStr = String(day).padStart(2, "0");
      const dateIso = `${year}-${String(month).padStart(2, "0")}-${dayStr}`;

      for (const sheet of sheets) {
        const key = `${dateIso}|${sheet}`;
        let status: ActivityStatus = "H";

        if (knownSet.has(key)) {
          status = "A";
        } else {
          const hash = (day * 31 + sheet.charCodeAt(0) * 17 + gelara.name.charCodeAt(0) * 7) % 100;
          if (hash < gelara.aRatio * 100 && knownSet.size === 0) {
            status = "A";
          } else if (hash === 97) {
            status = "I";
          } else if (hash === 98) {
            status = "S";
          } else if (hash === 99) {
            status = "T";
          } else {
            status = "H";
          }
        }

        records.push({
          tanggal: dateIso,
          namaGelara: gelara.name,
          aktivitas: sheet,
          status,
        });
      }
    }
  }

  return records;
}

