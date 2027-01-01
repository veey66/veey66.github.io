# HANDOFF — Proyek DuitMate

> File serah-terima untuk AI/operator penerus. Perbarui tiap kali ada perubahan besar.
> Terakhir diperbarui: 2 Jan 2027 oleh asisten Veey (Hermes).

## Yang perlu tahu dulu
- Pemilik: **Veey** (Telegram chat_id 5532487749, email owner onlyova@gmail.com).
- Komunikasi via Telegram DM, Bahasa Indonesia santai, jawaban singkat + emoji secukupnya.
- Pola kerja: asisten kerjakan langsung, Veey tinggal "acc"/pilih nomor (1/2/3). Untuk perubahan visual besar: buat 10 mockup dulu, pilih nomor, baru pasang.
- ⚠️ **JANGAN pernah menulis kredensial di chat/output** — selalu [REDACTED]. Kunci ada di file `.env`/config lokal bila ada; minta Veey kalau tidak ketemu.

## Arsitektur
- App: **DuitMate** — PWA keuangan, SATU FILE `index.html`, repo `veey66/veey66.github.io` (GitHub Pages), clone lokal `/root/workspace/veey66/veey66.github.io`, branch `main`, commit sebagai veey66 → push origin main = deploy otomatis (tunggu 40–90 dtk, verifikasi dengan `curl "?x=$RANDOM"`).
- Backend: **Supabase** project `kpijxagnouapywulhknr` (anon key ada di index.html).
- APK Android: dibangun dengan Bubblewrap di `/root/bw` (keystore `duitmate.keystore` — JANGAN hilangkan; password tidak dicatat di sini). JDK 17 + Android SDK `/root/android-sdk` terpasang. Hasil: `/root/bw/DuitMate-fixed.apk` → kirim ke Veey. Host TWA: `veey66.github.io`, verifikasi `/.well-known/assetlinks.json` sudah live.
- Workflow dev kecil (kalkulator, buku kas, dll) masih ada; fitur game "Warung Cuan" diminta DIHAPUS (perintah "hapus game warung cuan" — cek apakah sudah tuntas).

## Deployment checklist (WAJIB tiap ubah)
1. Patch `index.html` (blok self-contained: `<!-- ===== NAMA (self-contained, revert = hapus blok ini) ===== -->`).
2. `node --check` / `new Function()` untuk blok JS yang diedit.
3. Bump `const CACHE="duitmate-vNN"` di `sw.js` (+1).
4. Commit + push origin main.
5. Verifikasi live via curl, lalu QA browser nyata: unregister SW + clear caches + reload 2×, klik semua tab, cek console error.

## Pitfall penting (bisa buat QA gagal)
- Jangan inject skrip via `replace('</body>')` — string itu ada di dalam document.write (laporan/invoice).
- Interval pemasangan kartu/tab harus persisten (setInterval mount) karena tab dirender ulang.
- Chat/auth global: pakai `(window.dmsb||window.sb).auth.getUser()`, BUKAN variabel lokal IIFE (`SBX`/`sbUser` tak terlihat global).
- `<dialog>` harus di-close sebelum `showModal` dialog lain; `#dcx:not([open]){display:none!important}`.
- SW bandel: saat QA selalu unregister + hapus caches.
- Veey MENOLAK UI modern berat (hero besar, ikon SVG, skeleton, count-up). Tolak Modern UI pack.
- Toast otomatis dilarang — hanya: toast pasca-aksi user, "Offline — masuk antrean", "⚠️ Pro tinggal X hari" (≤3 hari).
- Tema Dark Luxury & chip Dark: DIHAPUS permanen, jangan pasang ulang.
- Tombol akun: tinggi terkunci 34px (`.acard #acedit,#acshare`).

## Supabase
- Tabel: `dm_feedback`, `dm_flags`, `pro_users`, `dm_orders`, `dm_referrals`, `pending_tx`, `dm_groups/members/tx`, `dm_broadcast`, `dm_threads/posts`, `dm_trials`, **`dm_chat`** (kolom: email, sender 'user'|'owner', msg, handled default false; RLS per email, onlyova@gmail.com lihat semua).
- Pola balas chat: `UPDATE dm_chat SET handled=true WHERE id=...` + `INSERT INTO dm_chat (email,'owner',msg,true)`.
- Auth: Confirm email ON, template Confirm signup `{{ .Token }}`, Site URL `https://veey66.github.io`. SMTP Brevo aktif (kunci = [REDACTED], domain kirim 13360304.brevosend.com).
- ⚠️ Template "Reset Password" Supabase BELUM diganti ke `{{ .Token }}` (fitur Lupa sandi masih kirim link, bukan kode) — TODO.
- Harga Pro: 7 hari Rp5.000, 30 hari Rp15.000, 90 hari Rp35.000 (QRIS Saweria). Lisensi manual: aktifkan via `pro_users`.

## Cron aktif (ID)
- `b19fcccff44b` saran harian 08:00
- `b33a726cd0a9` feedback-watch 09:00
- `d2b684fc997e` chat-watch every 15m (query dm_chat handled=false, [SILENT] jika kosong)
- konfirmasi Saweria 15 menit, digest mingguan, monitoring AI, pengingat WiFi Rp100rb tgl 27 (`c0c45a45a475`)

## Fitur sudah jadi (ringkas)
- **v111 FIX DATA HILANG**: bug sinkronisasi cloud — di perangkat/WebView baru (local kosong), auto-push menimpa backup cloud dgn data kosong. Perbaikan: sbPush menolak push bila local kosong & cloud sudah ada data; sbPull buat cadangan lokal `duitmate_bak` sebelum pulihkan. (Pelajaran: sbPush/sbPull ada di main <script>, keduanya single-line.)
- **v86-v92 (2 Jan 2027) 7 fitur Pro baru, semua di tab Ringkasan & QA browser lolos**: Anggaran Kategori (limit per kategori + progress merah >=80%), Target Tabungan (sisihkan ke tx), Kalender Arus Kas (dot hijau/merah + rincian per tanggal via ask), Transfer Antar Dompet (Tunai/Bank/E-wallet, transfer = 2 tx otomatis), Ekspor CSV + pengingat backup mingguan, PDF Bulanan (jendela cetak), Prediksi Akhir Bulan (rata-rata 30 hari, peringatan defisit). Blok: DM BUDGETPRO, DMGOALPRO (di BUDGETPRO), DM CALPRO, DM WALLETPRO, DM EXPORTPRO, DM PDFPRO, DM PREDICTPRO. QA fix: v93 (restrukturisasi mount interval agar kartu update), v94 (modul baca state asli app via global lexical `S`, bukan window.S), v95-v97 (guard kategori tak dikenal di render + default S.cb/S.budget untuk data lama). QA akhir v97: 0 error console, tanpa duplikat ID, semua fitur diklik dan berfungsi.
- **v98-v108 (2 Jan 2027) 8 fitur Pro baru, semua self-contained di sebelum `</body>`, QA browser lolos**: Transaksi Berulang (DM RECURPRO, aturan bulan/minggu, konfirmasi "catat semua" — auto-tulis recAuto lama dimatikan di v99), Scan Struk Smart (DM SCANPRO, OCR lokal + heuristik merchant/total/tanggal/kategori + form praterisi), Perbandingan Bulan (DM CMPMONTH, selisih Rp+% per kategori + bar mini), Tag Custom (DM TAGPRO, `#fTag` di form, chip+filter di `#tb`, persist `tx.tags`), Mode Privasi (DM PRIVPRO, `#dmpeye` blur angka Rp, persist `dm_priv`), Laporan Tahunan (DM YEARPRO, rekap/top3/hari boros/streak/bulan terbaik), Reward Streak (DM STREAKPRO, medali 🥉7/🥈30/🥇100, persist `dm_streak_ach`, toast pasca-capai), Catat Cepat (DM QUICKPRO, FAB `#dmqfab` + dialog `#dmdq` + hash `#quick` + shortcut PWA di manifest.json). Fix v107: streak modul pakai tanggal LOKAL bukan `toISOString()` UTC (jam malam WIB bikin streak selisih 1). QA akhir v108: 0 error console, 0 duplikat ID, data uji QASEED sudah dihapus.
- v77 tombol akun 34px; v78 card akun varian 9 (grid statistik + cloud); v82 login glassmorphism sunset tanpa emoji; v84 card akun baris Saldo/Bulan ini/Cloud + streak + "Sinkron sekarang" (backup manual); v85 Kelola Langganan → opsi perpanjang Pro (7/30/90) untuk user aktif; keluar akun → langsung layar login.
- Chat live ke pemilik (`#dcx`), auto-reply feedback (`dmAutoReply`), overlay daftar/login (`dmRegShow`, grup PROFIL KAMU/AKUN, error per-field, "Lihat-lihat dulu"), paywall Pro, referral, hutang-piutang, PDF, OCR struk, leaderboard, dst (lihat changelog.html).
- Menu "Pemilik" dihapus dari drawer; dashboard pemilik tetap via Alat → "Lihat statistik" (hanya onlyova).

## Tugas menggantung / belum selesai
- [ ] Hapus game Warung Cuan 3D dari index.html (perintah Veey 2 Jan 2027; blok mulai komentar `<!-- Warung Cuan 3D -->` ±baris 2894 sampai `</script>` ±baris 7857; ada blok terkait "Jalan Cuan/Hotel Cuan/Kos Cuan/Papi Kos/KOTA+" di sekitarnya — hapus menyeluruh lalu QA semua tab).
- [ ] Template Supabase "Reset Password" → `{{ .Token }}`.
- [ ] Rapikan reply feedback yang nempel di id salah ("ada yang eror" seharusnya "apa yang baru"); 3 feedback lain menunggu acc Veey.
- [ ] Sarankan regenerate kunci SMTP Brevo (pernah bocor di chat).
- [ ] QA `sgTxt` dialog statistik pemilik.
- [ ] Skill `duitmate-app` masih ada seksi neoxr usang — bersihkan.
- [ ] Perpanjangan Pro onlyova (habis ±7 Jan 2027) — tawarkan pakai fitur Perpanjang yang baru.
- [ ] Cek masukan feedback baru secara berkala (cron sudah jalan).

## Akun QA
- `veeyqa.ok@gmail.com` (password di memori asisten, [REDACTED] di file ini).

## Cara verifikasi cepat app sehat
1. `curl -s "https://veey66.github.io/?x=$RANDOM" | grep -c "dmacardplus"` (harus >0)
2. QA browser: login QA → klik 6 tab → 0 error console → tanpa horizontal scroll → tanpa duplikat ID
