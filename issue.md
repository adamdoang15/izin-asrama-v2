# Issue: Tambah Fitur Batal Pilihan & Tombol Submit pada Absen Sholat Santri

## 1. Ringkasan Masalah
Saat ini di halaman `/absen-sholat` untuk Santri (`src/components/absen-sholat/AbsenSholatSantri.tsx`):
1. Setiap kali mengklik tombol status (**Sudah Sholat**, **Sakit**, **Berhalangan**), sistem langsung menyimpan ke database (*auto-save* per tombol) tanpa **tombol Submit**.
2. Jika santri salah menekan pilihan atau ingin mengosongkan kembali status yang sudah dipilih, pilihan tersebut **tidak bisa dibatalkan**.

---

## 2. Penyebab (Root Cause)
1. **Client (`AbsenSholatSantri.tsx`)**: Handler `pilihStatus` langsung memanggil `simpanAbsenSholatAction` pada setiap klik tombol dan tidak menangani kondisi *toggle off* saat tombol yang sedang aktif diklik ulang.
2. **Server Action & Service (`src/app/absen-sholat/actions.ts`, `src/services/absen-sholat.service.ts`)**: Hanya menyediakan aksi `upsert` satu waktu sholat saja, belum mendukung penyimpanan sekaligus (batch) maupun penghapusan/pembatalan status yang dikosongkan.

---

## 3. Rencana Perbaikan (High Level — Prinsip Ponytail)
1. **Ubah Interaksi Client (`src/components/absen-sholat/AbsenSholatSantri.tsx`)**:
   - Simpan pilihan 5 waktu sholat di state lokal terlebih dahulu (jangan langsung tembak server saat tombol status diklik).
   - **Bisa membatalkan pilihan**: Jika tombol status yang sedang aktif diklik kembali, hapus pilihan untuk waktu sholat tersebut (kembali ke `"Belum dicatat"`).
   - **Tambahkan tombol Submit** (misal *"Simpan Absen"*): Nonaktifkan tombol jika tidak ada perubahan dibanding data tersimpan, dan tampilkan status loading/sukses/error yang jelas saat dikirim.
2. **Dukung Simpan & Hapus Sekaligus di Server (`actions.ts` & `absen-sholat.service.ts`)**:
   - Terima map status untuk 5 waktu sholat (`status` atau `null` jika dibatalkan).
   - Untuk waktu sholat yang terisi status → lakukan `upsert`.
   - Untuk waktu sholat yang dibatalkan (`null`/kosong) → lakukan `delete` pada tabel `absen_sholat` milik user untuk **tanggal hari ini (WIB)**.
   - Tetap paksa tanggal hari ini WIB di server dan `revalidatePath("/absen-sholat")` setelah berhasil.

---

## 4. Kriteria Selesai (Acceptance Criteria)
1. Mengklik tombol status hanya mengubah pilihan di tampilan (belum tersimpan ke database sebelum tombol **Simpan Absen** ditekan).
2. Mengklik ulang tombol status yang sedang aktif akan **membatalkan pilihan** tersebut (kembali ke `"Belum dicatat"`), baik untuk pilihan baru maupun data yang sebelumnya sudah tersimpan di database.
3. Mengklik tombol **Simpan Absen** menyimpan semua perubahan sekaligus (termasuk menghapus data waktu sholat yang dibatalkan), dan tetap bertahan setelah halaman di-refresh.
4. `npx tsc --noEmit` berjalan tanpa error.
