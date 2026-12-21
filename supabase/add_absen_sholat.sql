-- Migrasi: Halaman sementara absen sholat 5 waktu (program kepulangan)
-- Jalankan di Supabase SQL Editor

create table if not exists public.absen_sholat (
  id bigint generated always as identity primary key,
  user_id bigint not null references public.users(id) on delete cascade,
  tanggal date not null,
  waktu_sholat text not null check (waktu_sholat in ('SUBUH','DZUHUR','ASHAR','MAGHRIB','ISYA')),
  status text not null check (status in ('SUDAH_SHOLAT','SAKIT','BERHALANGAN')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint absen_sholat_unique unique (user_id, tanggal, waktu_sholat)
);

create index if not exists idx_absen_sholat_tanggal on public.absen_sholat(tanggal);

alter table public.absen_sholat enable row level security;

drop policy if exists "Deny all direct access to absen_sholat" on public.absen_sholat;
create policy "Deny all direct access to absen_sholat"
  on public.absen_sholat for all to anon, authenticated using (false);
