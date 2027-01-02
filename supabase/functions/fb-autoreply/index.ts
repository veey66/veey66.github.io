// Edge Function: fb-autoreply
// Dipanggil Database Webhook saat INSERT ke dm_feedback.
// Balas otomatis berdasar kata kunci; bug/error tetap status "new".
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

Deno.serve(async (req: Request) => {
  try {
    const payload = await req.json();
    const row = payload.record || payload.new || (payload.type === "INSERT" ? payload.record : null);
    if (!row || !row.id) return new Response(JSON.stringify({ ok: true, skip: "no row" }), { status: 200 });
    if (row.reply) return new Response(JSON.stringify({ ok: true, skip: "already replied" }), { status: 200 });

    const sb = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!
    );
    const msg = (row.msg || "").toLowerCase();
    const T = "— Tim DuitMate";
    let reply = "";
    let done = true;

    if (/(error|eror|bug|gagal|rusak|salah|crash|tidak bisa|nggak bisa)/.test(msg)) {
      reply = "Terima kasih laporannya! 🙏 Bisa tulis detailnya: langkah yang kamu lakukan + jenis device (HP/PC, APK/Chrome)? Langsung kucek — " + T;
      done = false; // laporan bug tetap "new" untuk diperiksa pemilik
    } else if (/(halo|hai|hello|hi\b|baru|pengguna baru|gabung|daftar)/.test(msg)) {
      reply = "Halo! Selamat datang di DuitMate 😄 Mulai dengan catat transaksi pertamamu di tab +, dan hubungkan Cloud Sync di tab Akun biar datanya aman. Ada yang bingung? Chat aja di sini — Tim DuitMate";
    } else if (/(apa yang baru|baru apa|update|versi|fitur baru)/.test(msg)) {
      reply = "Baru: pendaftaran akun otomatis + login kode Gmail, tampilan premium, card akun baru, rekap tahunan, anggaran kategori, kalender arus kas, scan struk, dan banyak lagi! Detail lengkap di changelog di app 😄 — Tim DuitMate";
    } else if (/(langgan|pro\b|harga|premium|vip|beli|upgrade|perpanjang)/.test(msg)) {
      reply = "Buka tab Akun → Kelola Langganan → pilih paket Pro (7 hari Rp5.000 / 30 hari Rp15.000 / 90 hari Rp35.000) via QRIS. Pro membuka semua fitur premium ✨ — Tim DuitMate";
    } else if (/(gratis|bebas|free)/.test(msg)) {
      reply = "Betul, DuitMate gratis untuk fitur dasar 🆓 Fitur Pro (limit kategori, arus kas, laporan PDF, scan struk) opsional kalau mau lebih lengkap — Tim DuitMate";
    } else {
      reply = "Makasih banyak masukannya! 🙏 Akan ditimbang untuk pengembangan berikutnya — Tim DuitMate";
    }

    const { error } = await sb
      .from("dm_feedback")
      .update(done ? { reply, status: "done" } : { reply })
      .eq("id", row.id);
    if (error) return new Response(JSON.stringify({ ok: false, err: error.message }), { status: 500 });
    return new Response(JSON.stringify({ ok: true, replied: true, status: done ? "done" : "new" }), { status: 200 });
  } catch (e) {
    return new Response(JSON.stringify({ ok: false, err: String(e) }), { status: 500 });
  }
});
