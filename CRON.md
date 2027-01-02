# CRON — Panduan Monitoring DuitMate (buku saku)

> Cara cek manual semua hal penting DuitMate, tanpa bantuan AI.
> Semua perintah tinggal copy-paste. Terakhir diperbarui: 2 Jan 2027.

## 1. 🟢 Cek site hidup (uptime)
Buka di browser HP/PC:
```
https://veey66.github.io/?x=123
```
- Muncul app DuitMate = OK
- Atau otomatis: **tab Actions di GitHub** sudah cek tiap 15 menit (workflow "Uptime check"). Kalau merah = site down.

## 2. 📦 Cek file penting lengkap
Buka satu-satu, semuanya harus tampil bukan 404:
- `https://veey66.github.io/sw.js` (harus ada tulisan `duitmate-vNN`)
- `https://veey66.github.io/manifest.json`
- `https://veey66.github.io/changelog.html`

## 3. 🚀 Cek deploy terakhir
- Buka https://github.com/veey66/veey66.github.io/actions
- Run paling atas harus **hijau**. Merah = deploy gagal.

## 4. 📬 Cek feedback baru
- Buka https://supabase.com/dashboard/project/kpijxagnouapywulhknr
- **Table Editor → `dm_feedback`** → urutkan `created_at` terbaru
- Yang `status = new` belum dibalas. Balas: edit kolom `reply`, ubah `status` → `done`.

## 5. 💬 Cek chat user ke pemilik
- Supabase → **Table Editor → `dm_chat`**
- Yang `handled = false` = chat user belum dibalas
- Balas: insert baris baru (`sender` = `owner`, `handled` = `true`) + ubah chat user jadi `handled = true`

## 6. 💳 Cek order Pro (Saweria)
- Supabase → **Table Editor → `dm_orders`** → urutkan `created_at` terbaru
- `status = pending` + sudah dibayar di app Saweria → ubah `status` jadi `paid` + isi `paid_at`
- Aktifkan Pro: Table Editor → `pro_users` → insert/update baris:
  - `email` = email pembeli
  - `plan` = `pro`
  - `expires_at` = tanggal sekarang + masa pakai (7 hari Rp5.000 / 30 hari Rp15.000 / 90 hari Rp35.000)

## 7. 👤 Cek user Pro aktif
- Supabase → **Table Editor → `pro_users`**
- `expires_at` lebih dari hari ini = masih aktif

## 8. 🧹 Bersih-bersih berkala (mingguan, opsional)
- Hapus baris `dm_feedback` yang sudah `done` lebih dari 30 hari
- Cek penggunaan storage Supabase (menu Settings → Usage)

## Catatan keamanan
- **Jangan pernah** share service_role key di chat/publik. Kalau pernah bocor: Settings → API → Reset.
- Password Supabase & Saweria tidak dicatat di file ini.
