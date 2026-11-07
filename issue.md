# Issue: Penyelarasan Perilaku Cache Track Record (Samakan Environment Dev & Prod)

## 1. Masalah (Problem Statement)
Saat ini terdapat perbedaan logika (*environment branching*) pada mekanisme cache Track Record antara lingkungan **Development (dev)** dan **Production (prod)**:
- Pada dev, durasi cache dibuat sangat singkat (10 detik) dan sengaja melewati (*bypass*) pembacaan Redis.
- Pada prod, durasi cache adalah 15 menit dan memanfaatkan Redis secara penuh.

Perbedaan perilaku ini membingungkan karena apa yang terjadi di localhost tidak mencerminkan perilaku sebenarnya di production. Sesuai arahan, alur kerja di dev dan prod harus **disamakan seutuhnya** agar konsisten, dapat diprediksi, dan tidak membingungkan.

---

## 2. Sasaran Perubahan (Objective)
1. **Dev-Prod Parity**: Menghilangkan percabangan `isDev`. Dev dan prod menggunakan konfigurasi TTL cache dan pembacaan Redis yang identik.
2. **Satu Alur Pembaruan Data**: Kapan pun spreadsheet diubah (baik di dev maupun prod), data terbaru dapat langsung ditarik secara instan menggunakan tombol **"Segarkan Data"** (*on-demand revalidation*).
3. **Penyederhanaan Kode (*Deletion over Addition*)**: Menghapus percabangan ternary environment agar kode lebih ringkas, minim risiko bug, dan mudah dirawat.

---

## 3. Panduan Pengerjaan (High-Level Scope - *Skill /ponytail*)
> *Gunakan pendekatan paling minimal: hapus logika branching yang membedakan dev dan prod, satukan menjadi satu aturan standar.*

- **Berkas Terkait**: `src/services/track-record.service.ts`
- **Langkah-langkah**:
  1. Hapus variabel `isDev` dan satukan konstanta TTL (memori cache dan Redis) ke satu durasi standar yang sama (misal 15 menit).
  2. Hapus pengecekan `!isDev` pada pembacaan Redis di `getRawTrackRecords`, sehingga dev dan prod sama-sama membaca Redis jika koneksi tersedia.
  3. Pastikan alur tombol "Segarkan Data" (via `clearTrackRecordCache`) tetap menjadi pemicu resmi untuk membersihkan cache dan menyinkronkan data terbaru kapan saja diperlukan.

---

## 4. Kriteria Keberhasilan (Acceptance Criteria)
- [x] Tidak ada lagi variabel `isDev` atau percabangan ternary environment di `src/services/track-record.service.ts`.
- [x] Perilaku pembacaan dan penyimpanan cache di dev dan prod berjalan persis sama.
- [x] Tombol "Segarkan Data" sukses membersihkan cache dan menarik data baru dari spreadsheet di semua environment.
- [x] Pengecekan `npx tsc --noEmit` dan `npm run lint` selesai dengan **0 error & 0 warning**.

