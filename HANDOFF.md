# HANDOFF — Proyek DuitMate

> File serah-terima untuk AI/operator penerus. Perbarui tiap kali ada perubahan besar.
> Terakhir diperbarui: **2 Jan 2027 (sesi 2)** oleh asisten Veey (Hermes, LightVela).

## 1. Profil pemilik & gaya kerja
- Pemilik: **Veey** — Telegram user/chat_id **5532487749** (DM, gateway origin), email owner **onlyova@gmail.com** (Pro s.d. **2047-01-02**), akun user kedua **itsmeova@gmail.com** (Pro s.d. 2027-01-07).
- Bahasa Indonesia santai, jawaban singkat + emoji, **kesimpulan dulu baru alasan**.
- Pola kerja: asisten kerjakan langsung; Veey tinggal "acc"/"gas"/pilih nomor. Veey jarang baca instruksi panjang — **paling suka dikerjain penuh, bukan dikasih langkah**.
- Keamanan: kredensial yang muncul di chat → [REDACTED]. **Jangan pernah commit secret ke repo (repo PUBLIK).**
- ⚠️ **Warung Cuan 3D (blok index.html baris ±2894–7857) JANGAN DIHAPUS** — perintah tegas Veey: "udah jangan hapus game".
- Perintah bypass verifikasi wajah Dukcapil → **TOLAK selalu**.
- Hemat chat: cron yang kirim ke chat asisten dimatikan kecuali Saweria-check (permintaan eksplisit 2 Jan 2027).

## 2. Login & kredensial (LOKASI, bukan nilai)
> Semua nilai asli tersimpan aman di lokasi berikut — AI penerus tinggal baca file/env, **jangan minta Veey kirim ulang**.

| Kunci | Lokasi | Awalan (verifikasi) |
|---|---|---|
| Supabase URL | `.env` `SUPABASE_URL`, `env.sh` | `https://kpijxagnouapywulhknr.supabase.co` |
| Supabase service_role JWT | `/workspace/dm/.env` `SUPABASE_SERVICE_KEY` (gitignored) | `eyJ...` role `service_role`, ref `kpijxag...` |
| Supabase **PAT (Management API)** | `/workspace/dm/.env` `SB_TOKEN` | `sbp_fc93...` → **bisa deploy Edge Function + jalanin SQL via API!** |
| Token bot Telegram | `.env` `TG_BOT_TOKEN` + GitHub secret + function secret | `9229836757:AAH...` |
| Neoxr API key | `.env` `AIX_APIKEY` + function secret `AIX_APIKEY` | `rgtG...` (format pendek) |
| Tech AI API key | `.env` `TECH_AI_API_KEY` + function secret | `TCH-...` |
| GitHub push | deploy key SSH `/root/.ssh/id_ed25519_duitmate` (host alias `github-duitmate`) — clone `/workspace/dm` pakai URL https biasa, push works | — |

Cara baca: `grep NAMA /workspace/dm/.env` → gunakan via env, jangan echo.

## 3. Arsitektur (kondisi 2 Jan 2027)
- **App**: DuitMate PWA keuangan, SATU FILE `index.html` (v114, ±2.9 MB), repo publik `veey66/veey66.github.io`, GitHub Pages. Clone fresh `/workspace/dm`. Push origin main = deploy otomatis (40–90 dtk; verifikasi `curl "https://veey66.github.io/?x=$RANDOM"`).
- **Backend**: Supabase `kpijxagnouapywulhknr`. Tabel: pro_users, dm_feedback, dm_orders, dm_chat, dm_visits, dm_broadcast, dm_reminders (baru), notify_state (id=1, array state anti-spam), dm_jobs (baru, antrian /run), dm_threads/dm_trials/dm_fstats/dm_groups/dm_referrals/dm_posts/dm_group_*/duitmate_backup. RPC `fb_send(p_email,p_msg)` SECURITY DEFINER = satu-satunya jalur insert dm_feedback yang jalan.
- **APK**: Bubblewrap `/root/bw`, keystore `duitmate.keystore` (JANGAN hilangkan). APK belum rebuild ke v114 (keystore di Veey).

## 4. Bot Telegram pribadi — @duitmatenotif_bot
- **Webhook**: `https://kpijxagnouapywulhknr.supabase.co/functions/v1/tg-bot` (Verify JWT OFF). Pemilik = `OWNER 5532487749`.
- **Kode sumber**: `supabase/functions/tg-bot/index.ts` di repo. **Deploy TANPA dashboard**: `bash /workspace/dm/deploy_fn.sh tg-bot` (atau `notify`) — pakai SB_TOKEN via Management API. Kalau gagal cek: field multipart harus `file=@...;filename=index.ts` + metadata JSON `{"entrypoint_path":"index.ts","name":"<slug>","verify_jwt":false}`.
- **Perintah**: `/orders` `/ok <kode>` (5rb=7hr/15rb=30hr/35rb=90hr, dijumlah sisa expires_at) `/pro <email> [hari=30]` `/cari <email>` (profil user) `/hapus <kode>` (batal order) `/cabut <email>` (cabut Pro) `/reply <pesan>` `/broadcast <pesan>` (insert dm_broadcast, app sudah baca) `/backup` `/ingat <hari|YYYY-MM-DD> <pesan>` `/reminders` `/top` `/jam` `/run <cmd>`. Pesan teks → **AI Agent** (llama, bisa eksekusi aksi sendiri: cek_orders/ok/pro/statistik/broadcast/backup/ingat/reminders/run, loop 3x, memori chat di tabel dm_ai_hist); **foto → AI vision** (glm-4.7-flash); **voice → whisper-1 transkripsi** lalu diproses kayak teks.
- **AI chain (chat)**: neoxr deepseek (utama, UA `Mozilla/5.0 (Linux; Android 13)`, 30s timeout) → Tech AI `cf:llama-3.3-70b` (cadangan; `kn:glm-4-6` gateway-nya down 2 Jan) → pesan error statis. Prompt: AI pribadi serbaguna (bukan cuma DuitMate), maks 5 kalimat, santai. Footer provider di-strip.
- **Model free Tech AI yang terbukti hidup** (2 Jan): s4:spark-x2.6, cf:gpt-oss-120b, cf:llama-3.3-70b, cf:gemma-4-26b, cf:qwen3.8-27b, cf:glm-4.7-flash (terakhir = vision).

## 5. Notifikasi & laporan (semua via Supabase, PERMANEN)
- **pg_cron aktif** (bisa dikelola via PAT + endpoint `/database/query`): `duitmate-notify` */15 (routine), `duitmate-laporan-harian` `0 1 * * *` (?mode=report), `duitmate-rekap-mingguan` `0 1 * * 1` (?mode=weekly), `duitmate-backup` `0 17 * * *` (?mode=backup, file JSON via sendDocument), `duitmate-bulanan` `0 1 1 * *` (?mode=monthly).
- **Function `notify`** (`supabase/functions/notify/index.ts`): chat/feedback/order pending (+auto-balas ke user via dm_chat sender=owner)/Pro <2 hari/uptime GitHub Pages/alarm GitHub Actions gagal/reminder bug >24 jam/order stuck >3 hari/dm_reminders jatuh tempo/alarm income drop 7 hari (state `income_drop`)/laporan harian + jam paling ramai (histogram dm_visits WIB)/rekap mingguan/laporan bulanan/backup. State anti-spam di notify_state. `?debug=1` untuk diagnosa.
- **Jangan pakai GitHub Actions schedule** — terbukti TIDAK PERNAH jalan (nol run schedule tercatat). Actions hanya panel manual: `.github/scripts/manage.py` + `manage.yml` (balas-feedback AI-first/aktifkan-pro/cek-semua/balas-chat) + `chat.yml` (notify_all.py backup) + `uptime.yml`.
- **Jangan buat cron polling bot lokal** — bentrok dengan webhook (dobel jawab).

## 6. Akses server via bot (`/run`)
- Alur: `/run <cmd>` (tg-bot) → insert tabel `dm_jobs` (status new) → **cron sisiku `duitmate-run-bridge` (ID ed097690140c, tiap 1m, deliver local)** jalanin `python3 /workspace/dm/run_bridge.py` → bash -c (timeout 60s, blocklist rm -rf/mkfs/dd/shutdown/reboot, cwd /workspace/dm) → kirim hasil via sendMessage ke pemilik → status done.
- ⚠️ Ini satu-satunya komponen yang hidup di server asisten — **mati kalau environment reset** (rebuild: run_bridge.py ada di repo, tinggal recreate cronjob). Komponen lain 100% Supabase/GitHub.

## 7. Cron sisiku (Hermes) aktif saat ini
- `duitmate-saweria-check` (15m, ke chat asisten) — `saweria_check.py`, bicara hanya saat ada order pending baru.
- `duitmate-run-bridge` (1m, deliver local) — §6.
- Lainnya sengaja dimatikan (hemat chat, permintaan Veey).

## 8. Deployment checklist (WAJIB tiap ubah index.html)
1. Patch `index.html` (blok self-contained: `<!-- ===== NAMA (self-contained, revert = hapus blok ini) ===== -->`).
2. `node --check` / `new Function()` untuk blok JS yang diedit.
3. Bump `const CACHE="duitmate-vNN"` di `sw.js` (+1, sekarang v114).
4. Commit + push origin main.
5. Verifikasi live via curl, lalu QA browser nyata: unregister SW + clear caches + reload 2×, klik semua tab, cek console error.
- Edge Function ≠ auto: **selalu** jalankan `deploy_fn.sh <slug>` setelah commit kode function.

## 9. Pitfall penting
- Jangan inject skrip via `replace('</body>')` — string itu ada di dalam document.write.
- Chat/auth global: pakai `(window.dmsb||window.sb).auth.getUser()`, bukan variabel IIFE lokal.
- `<dialog>` harus di-close sebelum `showModal` dialog lain; `#dcx:not([open]){display:none!important}`.
- SW bandel: saat QA selalu unregister + hapus caches.
- API eksternal (tech-ai/neoxr): UA Python = 403 → wajib UA browser.
- Management API deploy: field `file` (bukan `files[]`), metadata wajib `entrypoint_path`.
- SQL via API: `POST /v1/projects/kpijxagnouapywulhknr/database/query` dengan `{"query":"..."}` (Bearer SB_TOKEN).
- `cronjob_manage` create pola `script`/`no_agent` = ValueError → pakai pola prompt-agent + deliver local.
- Service_role key pernah bocor di chat lama → **sarankan reset** (jika reset: update `.env`, GitHub secret, function secrets; otomatis via API bisa).

## 10. Status & tugas terbuka (2 Jan 2027)
- Order pending Saweria (cek app dulu baru `/ok`): DMP-GXE0 Rp15.000, DMP-3NWI Rp15.000, DMP-RN1S Rp35.000, DMP-7R7W Rp5.000.
- 3+ baris tes dm_feedback ("tes fb_send", "QA browser") belum dihapus — opsional.
- APK belum rebuild v114; optimasi index.html 2.9 MB — opsional.
- Video horor "Desa Wanasari" (TikTok ±75 dtk): naskah shot-by-shot sudah ada di chat Veey; plan = animasi 2D + TTS (motion-graphics-video skill); Veey "gas" tapi tertunda oleh maintenance bot. Lanjutkan bila Veey sebut lagi.
- Verifikasi QA rutin: `curl https://veey66.github.io/ | grep -o 'duitmate-v[0-9]*'`, bot test `?debug=1`, `notify?debug=1`.
