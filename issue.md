# Issue: Tampilkan Daftar Gelara yang Belum Mengajukan Izin di Rekap Sholat Pengurus

## 1. Ringkasan Kebutuhan
Pada halaman **Rekap Sholat** (`/absen-sholat`) untuk Pengurus, saat ini hanya gelara yang sudah memiliki izin aktif (atau sudah mengisi absen) yang ditampilkan.

Pengurus membutuhkan cara mudah untuk melihat **siapa saja gelara aktif yang belum mengajukan izin** langsung dari halaman yang sama.

---

## 2. Kondisi Saat Ini (Root Cause)
1. Di `src/services/absen-sholat.service.ts` (`getRekapHarian`), data santri aktif difilter sehingga santri tanpa izin aktif dan tanpa catatan absen **dibuang** dari hasil (`santri.filter((s) => peserta.has(s.id))`).
2. Di `src/components/absen-sholat/RekapSholatPengurus.tsx`, belum ada penanda status izin maupun filter untuk memisahkan gelara yang **sudah izin** dan **belum izin**.

---

## 3. Rencana Perbaikan (High Level — Prinsip Ponytail)
Manfaatkan query `izinAktif` yang sudah ada di `getRekapHarian` (tidak perlu membuat endpoint atau halaman baru):

1. **Sertakan Status Izin di `src/services/absen-sholat.service.ts`**:
   - Tambahkan properti `hasIzin: boolean` pada tipe `RekapSantri`.
   - Hapus pemfilteran yang membuang santri tanpa izin di `getRekapHarian` — kembalikan semua santri aktif beserta nilai `hasIzin` (`true` jika punya izin berstatus `MENUNGGU`, `PERLU_REVISI`, `DISETUJUI`, atau `SEDANG_KELUAR`).
   - Pastikan jika query izin gagal (`izinError`), ada fallback yang aman agar tampilan tidak menyesatkan.

2. **Tambahkan Filter & Penanda di `src/components/absen-sholat/RekapSholatPengurus.tsx`**:
   - Tambahkan filter **Status Izin** (pilihan: *Semua*, *Sudah izin*, *Belum izin*) sejajar dengan filter Tanggal, Kelas, dan Cari nama.
   - Tampilkan penanda/badge singkat **"Belum izin"** pada baris gelara yang `hasIzin === false`.
   - Tampilkan ringkasan yang jelas: hitung **Sudah melapor**, **Belum melapor** (dari gelara yang sudah izin/melapor), dan **Belum izin** agar pengurus mudah memantau keduanya tanpa tercampur.

---

## 4. Kriteria Selesai (Acceptance Criteria)
1. Pengurus bisa melihat daftar seluruh gelara aktif yang **belum mengajukan izin** di `/absen-sholat` dengan memilih filter **Belum izin** (atau melihat badge *Belum izin* di tampilan *Semua*).
2. Filter **Tanggal**, **Kelas**, **Cari nama**, dan **Status Izin** dapat dikombinasikan dengan baik.
3. Statistik **Belum melapor** tidak keliru mencampur gelara yang memang belum punya izin aktif.
4. `npx tsc --noEmit` berjalan tanpa error.
