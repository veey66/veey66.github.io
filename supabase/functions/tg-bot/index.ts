// Supabase Edge Function: tg-bot
// Webhook Telegram -> balasan instan untuk pemilik DuitMate.
// Perintah: /orders, /ok <kode>, /pro <email> <hari>, /reply <pesan>. Pesan lain -> AI (Tech AI).
// Env secrets yang harus diset di dashboard: SUPABASE_SERVICE_KEY, TG_BOT_TOKEN, TECH_AI_API_KEY
// Verify JWT harus OFF (dipanggil oleh Telegram).

const SB_URL = Deno.env.get("SUPABASE_URL") ?? "https://kpijxagnouapywulhknr.supabase.co";
const SB_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? Deno.env.get("SUPABASE_SERVICE_KEY") ?? "";
const TG_TOKEN = Deno.env.get("TG_BOT_TOKEN") ?? "";
const AIX = Deno.env.get("TECH_AI_API_KEY") ?? "";
const OWNER = 5532487749;

const H = { apikey: SB_KEY, Authorization: `Bearer ${SB_KEY}`, "Content-Type": "application/json" };

async function sb(method: string, path: string, body?: unknown, extra?: Record<string, string>) {
  const r = await fetch(SB_URL + path, {
    method,
    headers: extra ? { ...H, ...extra } : H,
    body: body ? JSON.stringify(body) : undefined,
  });
  const raw = await r.text();
  return raw ? JSON.parse(raw) : [];
}

async function tg(method: string, params: Record<string, unknown>) {
  await fetch(`https://api.telegram.org/bot${TG_TOKEN}/${method}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(params),
  });
}

function stripFooter(t: string) {
  return t.split("\n")
    .filter((l) => !l.trim().startsWith(">") && !l.includes("AI Agent by") && !l.includes("tech-ai.sbs"))
    .join("\n").trim();
}

async function ai(instr, user) {
  // 1. Neoxr (deepseek) — utama, paling stabil
  const AIX2 = Deno.env.get("AIX_APIKEY") ?? "";
  if (AIX2) {
    try {
      const q = instr + "\n\nPesan: " + user.slice(0, 800);
      const r = await fetch(`https://api.neoxr.eu/api/deepseek?q=${encodeURIComponent(q)}&apikey=${AIX2}`, {
        headers: { "User-Agent": "Mozilla/5.0 (Linux; Android 13)" },
        signal: AbortSignal.timeout(30000),
      });
      const d = await r.json();
      if (d?.status && d?.data?.message) return d.data.message;
    } catch (e) { console.log("neoxr err", e); }
  }
  // 2. Tech AI — cadangan
  if (AIX) {
    try {
      const r = await fetch("https://tech-ai.sbs/api/v1/chat/completions", {
        method: "POST",
        headers: { Authorization: `Bearer ${AIX}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          model: "cf:llama-3.3-70b",
          messages: [{ role: "system", content: instr }, { role: "user", content: user.slice(0, 1500) }],
        }),
        signal: AbortSignal.timeout(30000),
      });
      const d = await r.json();
      const msg = d?.choices?.[0]?.message?.content?.trim();
      if (msg && !d?.error) return stripFooter(msg);
    } catch (e) { console.log("tech-ai err", e); }
  }
  return null;
}

function nextExpiry(days: number, current?: string) {
  const now = new Date();
  let base = now;
  if (current) {
    const d = new Date(current);
    if (!isNaN(d.getTime()) && d > now) base = d;
  }
  return new Date(base.getTime() + days * 86400000).toISOString().slice(0, 19) + "Z";
}

// ===== AI lihat gambar (vision, glm-4.7-flash) =====
async function aiVision(imgB64: string, caption: string) {
  const r = await fetch("https://tech-ai.sbs/api/v1/chat/completions", {
    method: "POST",
    headers: { Authorization: `Bearer ${AIX}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      model: "cf:glm-4.7-flash",
      messages: [{
        role: "user",
        content: [
          { type: "text", text: "Kamu AI pribadi pemilik DuitMate. Jelaskan gambar ini santai, bahasa Indonesia, singkat & berguna (maks 5 kalimat). Fokus ke informasi penting: kalau struk/bukti transfer sebutkan jumlah & penerima, kalau screenshot error sebutkan errornya. Kalau ada teks, bacakan yang relevan." + (caption ? `\n\nPesan pemilik: ${caption}` : "") },
          { type: "image_url", image_url: { url: `data:image/jpeg;base64,${imgB64}` } },
        ],
      }],
    }),
    signal: AbortSignal.timeout(60000),
  });
  const d = await r.json();
  return d?.choices?.[0]?.message?.content ? stripFooter(d.choices[0].message.content) : null;
}

// ===== AGENT: AI bisa minta eksekusi aksi =====
const AGENT_TOOLS = `Kamu AI AGENT pribadi pemilik DuitMate. Selain menjawab, kamu BISA eksekusi aksi.
Kalau perlu aksi, balas HANYA dengan JSON satu baris (tanpa teks lain):
{"aksi":"...","args":{...}}
Aksi tersedia:
- {"aksi":"cek_orders"} : lihat order pending
- {"aksi":"ok","args":{"kode":"DMP-XXXX"}} : konfirmasi bayar order -> Pro aktif (5rb=7hr,15rb=30hr,35rb=90hr)
- {"aksi":"pro","args":{"email":"x@gmail.com","hari":30}} : aktifkan Pro
- {"aksi":"cek_feedback"} : lihat feedback baru
- {"aksi":"statistik"} : statistik app (kunjungan, income, user pro, feedback)
- {"aksi":"broadcast","args":{"pesan":"..."}} : pengumuman ke semua user app
- {"aksi":"backup"} : backup database
- {"aksi":"ingat","args":{"hari":3,"pesan":"..."}} : pengingat N hari lagi
- {"aksi":"reminders"} : daftar pengingat
- {"aksi":"run","args":{"cmd":"ls"}} : jalankan perintah di server (hasil ±1 menit via Telegram)
Setelah aksi dieksekusi kamu dapat hasilnya, lalu laporkan ke pemilik santai (Indonesia, singkat).
Kalau nggak perlu aksi, jawab normal.`;

async function aiMsgs(convo) {
  if (!AIX) return null;
  try {
    const r = await fetch("https://tech-ai.sbs/api/v1/chat/completions", {
      method: "POST",
      headers: { Authorization: `Bearer ${AIX}`, "Content-Type": "application/json" },
      body: JSON.stringify({ model: "cf:llama-3.3-70b", messages: convo }),
      signal: AbortSignal.timeout(40000),
    });
    const d = await r.json();
    const msg = d?.choices?.[0]?.message?.content?.trim();
    return msg && !d?.error ? stripFooter(msg) : null;
  } catch (e) { console.log("aiMsgs err", e); return null; }
}

async function execAksi(req) {
  try {
    const a = req.aksi, g = req.args ?? {};
    if (a === "cek_orders") {
      const od = await sb("GET", "/rest/v1/dm_orders?status=eq.pending&order=created_at.desc&limit=10");
      return od.length ? od.map((r) => `${r.code}|${r.email}|Rp${r.amount}`).join("\n") : "tidak ada order pending";
    }
    if (a === "ok") {
      const od = await sb("GET", `/rest/v1/dm_orders?code=eq.${String(g.kode).toUpperCase()}`);
      if (!od.length) return "order tidak ditemukan";
      const o = od[0];
      if (o.status !== "pending") return `status order ${o.status}, bukan pending`;
      const amount = parseInt(o.amount ?? "0") || 0;
      const days = amount <= 15000 ? 30 : (amount <= 35000 ? 90 : 7);
      const email = String(o.email ?? "").toLowerCase().trim();
      const cur = await sb("GET", `/rest/v1/pro_users?email=eq.${email}`);
      const base = cur?.[0]?.expires_at && new Date(cur[0].expires_at) > new Date() ? new Date(cur[0].expires_at) : new Date();
      const exp = new Date(base.getTime() + days * 86400000).toISOString().slice(0, 19) + "Z";
      await sb("PATCH", `/rest/v1/dm_orders?code=eq.${o.code}`, { status: "paid" });
      await sb("POST", "/rest/v1/pro_users", { email, plan: "pro", expires_at: exp }, { Prefer: "resolution=merge-duplicates" });
      // selamat kalau ini order paid pertama user
      try {
        const paidAll = await sb("GET", `/rest/v1/dm_orders?email=eq.${email}&status=eq.paid&select=id`);
        if (paidAll.length === 1) {
          await sb("POST", "/rest/v1/dm_chat", {
            email, sender: "owner",
            msg: "🎉 SELAMAT! Ini pembayaran pertamamu — kamu resmi jadi user Pro DuitMate! Terima kasih sudah percaya 🙏 Kalau ada masukan, tulis di menu Feedback ya — kami baca semua. Nikmati fitur Pro! — Tim DuitMate",
            handled: true,
          });
        }
      } catch (_e) { }
      return `order ${o.code} (Rp${o.amount}) dibayar, Pro ${email} aktif s.d. ${exp}`;
    }
    if (a === "pro") {
      const days = parseInt(g.hari) || 30;
      const email = String(g.email).toLowerCase().trim();
      const cur = await sb("GET", `/rest/v1/pro_users?email=eq.${email}`);
      const base = cur?.[0]?.expires_at && new Date(cur[0].expires_at) > new Date() ? new Date(cur[0].expires_at) : new Date();
      const exp = new Date(base.getTime() + days * 86400000).toISOString().slice(0, 19) + "Z";
      await sb("POST", "/rest/v1/pro_users", { email, plan: "pro", expires_at: exp }, { Prefer: "resolution=merge-duplicates" });
      return `Pro ${email} aktif s.d. ${exp}`;
    }
    if (a === "statistik") {
      const now = new Date().toISOString();
      const d1 = new Date(Date.now() - 86400000).toISOString();
      const d7 = new Date(Date.now() - 7 * 86400000).toISOString();
      const vis1 = await sb("GET", `/rest/v1/dm_visits?created_at=gte.${d1}&select=id`);
      const vis7 = await sb("GET", `/rest/v1/dm_visits?created_at=gte.${d7}&select=id`);
      const paid = await sb("GET", "/rest/v1/dm_orders?status=eq.paid&select=amount");
      const od = await sb("GET", "/rest/v1/dm_orders?status=eq.pending&select=code,amount");
      const pro = await sb("GET", "/rest/v1/pro_users?select=email,expires_at");
      const fb = await sb("GET", "/rest/v1/dm_feedback?status=eq.new&select=id");
      const inc = paid.reduce((s, r) => s + (parseInt(r.amount) || 0), 0);
      const pot = od.reduce((s, r) => s + (parseInt(r.amount) || 0), 0);
      return "Statistik DuitMate:\n" +
        `👥 Kunjungan\n• 24 jam: ${vis1.length}\n• 7 hari: ${vis7.length}\n\n` +
        `💰 Income\n• Order paid: ${paid.length} (total Rp${inc.toLocaleString("id-ID")})\n` +
        `• Order pending: ${od.length} (potensi Rp${pot.toLocaleString("id-ID")})${od.length ? "\n• Kode: " + od.map((o) => `${o.code} Rp${o.amount}`).join(" · ") : ""}\n\n` +
        `💎 User Pro aktif: ${pro.filter((p) => p.expires_at > now).length} dari ${pro.length}\n` +
        `📬 Feedback baru: ${fb.length}`;
    }
    if (a === "cek_feedback") {
      const fb = await sb("GET", "/rest/v1/dm_feedback?status=eq.new&order=created_at.desc&limit=10");
      return fb.length ? fb.map((r) => `${r.email}: ${String(r.msg).slice(0, 60)}`).join("\n") : "tidak ada feedback baru";
    }
    if (a === "broadcast") {
      await sb("POST", "/rest/v1/dm_broadcast", { msg: String(g.pesan).slice(0, 300) });
      return "broadcast terkirim ke app";
    }
    if (a === "backup") {
      const r = await fetch(SB_URL + "/functions/v1/notify?mode=backup", { method: "POST", headers: { Authorization: `Bearer ${SB_KEY}` }, signal: AbortSignal.timeout(60000) });
      return r.ok ? "backup dikirim ke Telegram" : "backup gagal";
    }
    if (a === "ingat") {
      const due = new Date(Date.now() + (parseInt(g.hari) || 1) * 86400000).toISOString();
      await sb("POST", "/rest/v1/dm_reminders", { text: String(g.pesan).slice(0, 200), due_at: due });
      return `pengingat dibuat untuk ${due.slice(0, 10)}`;
    }
    if (a === "reminders") {
      const rem = await sb("GET", "/rest/v1/dm_reminders?done=eq.false&order=due_at.asc&limit=20");
      return rem.length ? rem.map((r) => `${String(r.due_at).slice(0, 10)}: ${r.text}`).join("\n") : "tidak ada pengingat aktif";
    }
    if (a === "run") {
      const cmd = String(g.cmd).slice(0, 300);
      const BLOCK = ["rm -rf /", "mkfs", "dd if=", "shutdown", "reboot"];
      if (BLOCK.some((b) => cmd.toLowerCase().includes(b))) return "perintah diblokir (berbahaya)";
      await sb("POST", "/rest/v1/dm_jobs", { cmd });
      return `perintah "${cmd}" dikirim ke server, hasil ±1 menit via Telegram`;
    }
    return `aksi "${a}" tidak dikenal`;
  } catch (e) { return "error eksekusi: " + String(e).slice(0, 120); }
}

Deno.serve(async (req) => {
  try {
    // mode diagnosa: ?debug=1
    const u = new URL(req.url);
    if (u.searchParams.get("debug") === "1") {
      let q = "ok";
      try {
        const t = await sb("GET", "/rest/v1/dm_orders?status=eq.pending&select=code&limit=5");
        q = `pending=${t.length}`;
      } catch (e) {
        q = "err " + String(e).slice(0, 150);
      }
      return new Response(JSON.stringify({
        sb_key_len: SB_KEY.length,
        tg_len: TG_TOKEN.length,
        aix_len: AIX.length,
        orders: q,
      }), { headers: { "Content-Type": "application/json" } });
    }
    const up = await req.json();
    const m = up?.message;
    if (!m || m.chat?.id !== OWNER) return new Response("ok");

    // Foto/gambar -> AI lihat
    if (m.photo) {
      const ph = m.photo[m.photo.length - 1];
      if ((ph.file_size ?? 0) > 5_000_000) {
        await tg("sendMessage", { chat_id: m.chat.id, text: "⚠️ Gambar terlalu besar (maks 5MB). Kirim yang lebih kecil ya." });
        return new Response("ok");
      }
      const f = await tg("getFile", { file_id: ph.file_id });
      const bin = await fetch(`https://api.telegram.org/file/bot${TG_TOKEN}/${f.file_path}`, { signal: AbortSignal.timeout(30000) });
      const buf = new Uint8Array(await bin.arrayBuffer());
      let s = "";
      for (let i = 0; i < buf.length; i += 8192) s += String.fromCharCode(...buf.subarray(i, i + 8192));
      const b64 = btoa(s);
      const desc = await aiVision(b64, String(m.caption ?? "").slice(0, 300));
      await tg("sendMessage", { chat_id: m.chat.id, text: ("👀 " + (desc ?? "AI gagal baca gambar, coba kirim ulang.")).slice(0, 4000) });
      return new Response("ok");
    }

    // Voice note -> transkripsi (whisper) -> diproses kayak teks
    if (m.voice || m.audio) {
      const ph = m.voice ?? m.audio;
      if ((ph.file_size ?? 0) > 10_000_000) {
        await tg("sendMessage", { chat_id: m.chat.id, text: "⚠️ Audio terlalu besar (maks 10MB)." });
        return new Response("ok");
      }
      const f = await tg("getFile", { file_id: ph.file_id });
      const bin = await fetch(`https://api.telegram.org/file/bot${TG_TOKEN}/${f.file_path}`, { signal: AbortSignal.timeout(30000) });
      const buf = new Uint8Array(await bin.arrayBuffer());
      const fd = new FormData();
      fd.append("file", new Blob([buf]), "voice.ogg");
      fd.append("model", "whisper-1");
      let txt = "";
      try {
        const tr = await fetch("https://tech-ai.sbs/api/v1/audio/transcriptions", {
          method: "POST", headers: { Authorization: `Bearer ${AIX}` }, body: fd, signal: AbortSignal.timeout(90000),
        });
        const d = await tr.json();
        txt = d?.text ?? "";
      } catch (e) { console.log("stt err", e); }
      if (!txt) {
        await tg("sendMessage", { chat_id: m.chat.id, text: "🎙️ Gagal transkrip suara (layanan STT lagi ngadat). Ketik aja ya, atau coba lagi nanti." });
        return new Response("ok");
      }
      await tg("sendMessage", { chat_id: m.chat.id, text: `🎤 "${txt.slice(0, 200)}"` });
      m.text = txt;
    }

    if (!m.text) return new Response("ok");

    const text = String(m.text).trim().slice(0, 500);
    const lower = text.toLowerCase();
    const reply = (t: string) => tg("sendMessage", { chat_id: m.chat.id, text: t.slice(0, 4000) });

    if (lower === "/orders") {
      const od = await sb("GET", "/rest/v1/dm_orders?status=eq.pending&order=created_at.desc&limit=10");
      if (!od.length) { await reply("✅ Tidak ada order pending."); }
      else {
        const lines = od.map((r: any) =>
          `• ${r.code} | ${r.email ?? "?"} | Rp${r.amount ?? "?"} | ${String(r.created_at).slice(5, 16).replace("T", " ")}`);
        await reply("💳 Order pending:\n" + lines.join("\n") + "\n\nKonfirmasi: /ok <kode>");
      }
      return new Response("ok");
    }

    if (lower.startsWith("/ok ")) {
      const kode = text.split(/\s+/)[1].trim().toUpperCase();
      const od = await sb("GET", `/rest/v1/dm_orders?code=eq.${kode}`);
      if (!od.length) { await reply(`⚠️ Order ${kode} tidak ditemukan.`); return new Response("ok"); }
      const o = od[0];
      if (o.status !== "pending") { await reply(`⚠️ Order ${kode} statusnya ${o.status} (bukan pending).`); return new Response("ok"); }
      const amount = parseInt(o.amount ?? "0") || 0;
      const days = amount <= 15000 ? 30 : (amount <= 35000 ? 90 : 7);
      const email = String(o.email ?? "").toLowerCase().trim();
      const cur = await sb("GET", `/rest/v1/pro_users?email=eq.${email}`);
      const exp = nextExpiry(days, cur?.[0]?.expires_at);
      await sb("POST", "/rest/v1/pro_users",
        { email, plan: "pro", expires_at: exp },
        { Prefer: "resolution=merge-duplicates,return=representation" });
      await sb("PATCH", `/rest/v1/dm_orders?code=eq.${kode}`, { status: "paid" });
      await reply(`💎 ${email} -> Pro +${days} hari (sampai ${exp.slice(0, 10)})\nOrder ${kode}: paid ✅`);
      return new Response("ok");
    }

    if (lower.startsWith("/pro")) {
      const parts = text.split(/\s+/);
      if (parts.length < 2) { await reply("⚠️ Format: /pro <email> <hari>\nContoh: /pro onlyova@gmail.com 30"); return new Response("ok"); }
      const email = parts[1].toLowerCase().trim();
      const days = parts[2] && /^\d+$/.test(parts[2]) ? parseInt(parts[2]) : 30;
      const cur = await sb("GET", `/rest/v1/pro_users?email=eq.${email}`);
      const exp = nextExpiry(days, cur?.[0]?.expires_at);
      await sb("POST", "/rest/v1/pro_users",
        { email, plan: "pro", expires_at: exp },
        { Prefer: "resolution=merge-duplicates,return=representation" });
      await reply(`💎 ${email} -> Pro aktif sampai ${exp.slice(0, 10)} (+${days} hari)`);
      return new Response("ok");
    }

    if (lower.startsWith("/reply")) {
      const isi = text.slice(6).trim();
      if (!isi) { await reply("⚠️ Format: /reply <pesan>\nContoh: /reply Halo makasih udah chat!"); return new Response("ok"); }
      const last = await sb("GET", "/rest/v1/dm_chat?sender=eq.user&order=created_at.desc&limit=1&select=email");
      if (!last.length) { await reply("⚠️ Tidak ada thread chat untuk dibalas."); return new Response("ok"); }
      const email = last[0].email;
      await sb("POST", "/rest/v1/dm_chat", { email, sender: "owner", msg: isi.slice(0, 500), handled: true });
      await sb("PATCH", `/rest/v1/dm_chat?email=eq.${email}&sender=eq.user&handled=eq.false`, { handled: true });
      await reply(`✅ Terkirim ke ${email}: ${isi.slice(0, 80)}`);
      return new Response("ok");
    }

    // Perintah: /ingat <hari|YYYY-MM-DD> <pesan> -> pengingat
    if (lower.startsWith("/ingat")) {
      const parts = text.slice(6).trim().split(/\s+/);
      const isi = text.slice(6).trim().replace(/^[^\s]+\s*/, "");
      if (parts.length < 2 || !isi) {
        await reply("⚠️ Format:\n/ingat 3 Bayar WiFi (3 hari lagi)\n/ingat 2027-01-27 Bayar WiFi");
        return new Response("ok");
      }
      let due;
      if (/^\d{4}-\d{2}-\d{2}$/.test(parts[0])) {
        due = new Date(parts[0] + "T09:00:00Z");
      } else if (/^\d+$/.test(parts[0])) {
        due = new Date(Date.now() + parseInt(parts[0]) * 86400000);
      } else {
        await reply("⚠️ Hari harus angka (mis. 3) atau tanggal YYYY-MM-DD");
        return new Response("ok");
      }
      await sb("POST", "/rest/v1/dm_reminders",
        { text: isi.slice(0, 200), due_at: due.toISOString(), done: false });
      await reply(`⏰ Oke! ${isi.slice(0, 60)} — kuingatkan ${due.toISOString().slice(0, 10)}`);
      return new Response("ok");
    }

    // Perintah: /reminders -> daftar pengingat
    if (lower.startsWith("/reminders") || lower === "/ingat") {
      const rem = await sb("GET", "/rest/v1/dm_reminders?done=eq.false&order=due_at.asc&limit=20");
      if (!rem.length) { await reply("✅ Tidak ada pengingat aktif. Buat: /ingat 3 <pesan>"); return new Response("ok"); }
      const lines = rem.map((r) => `⏰ ${String(r.due_at).slice(0, 10)} | ${r.text}`);
      await reply("📋 Pengingat aktif:\n" + lines.join("\n"));
      return new Response("ok");
    }

    // Perintah: /broadcast <pesan> -> pengumuman ke semua user (dm_broadcast)
    if (lower.startsWith("/broadcast")) {
      const isi = text.slice(10).trim();
      if (!isi) { await reply("⚠️ Format: /broadcast <pesan>\nContoh: /broadcast Update baru! Sekarang ada rekap mingguan 📊"); return new Response("ok"); }
      await sb("POST", "/rest/v1/dm_broadcast", { msg: isi });
      await reply(`📢 Broadcast terkirim ke app!\n"${isi.slice(0, 120)}"`);
      return new Response("ok");
    }

    // Perintah: /backup -> backup database sekarang
    if (lower.startsWith("/backup")) {
      try {
        const r = await fetch(SB_URL + "/functions/v1/notify?mode=backup", {
          method: "POST",
          headers: { Authorization: `Bearer ${SB_KEY}`, "Content-Type": "application/json" },
          signal: AbortSignal.timeout(60000),
        });
        await reply(r.ok ? "🗄️ Backup dimulai — file JSON bakal nyampe sebentar ⏳" : "⚠️ Backup gagal: " + await r.text());
      } catch (e) { await reply("⚠️ Backup gagal: " + String(e).slice(0, 100)); }
      return new Response("ok");
    }

    // Perintah: /run <cmd> -> eksekusi di server via jembatan (dm_jobs)
    if (lower.startsWith("/run")) {
      const cmd = text.slice(4).trim();
      if (!cmd) { await reply("⚠️ Format: /run <perintah shell>\nContoh: /run ls -la\nContoh: /run df -h"); return new Response("ok"); }
      await sb("POST", "/rest/v1/dm_jobs", { cmd });
      await reply("🖥️ Dikirim ke server — hasil nyampe ±1 menit ⏳");
      return new Response("ok");
    }

    // Perintah: /cari <email> -> profil lengkap user
    if (lower.startsWith("/cari")) {
      const email = text.slice(5).trim().toLowerCase();
      if (!email) { await reply("⚠️ Format: /cari <email>"); return new Response("ok"); }
      const pro = await sb("GET", `/rest/v1/pro_users?email=eq.${email}`);
      const od = await sb("GET", `/rest/v1/dm_orders?email=eq.${email}&order=created_at.desc&limit=10`);
      const ch = await sb("GET", `/rest/v1/dm_chat?email=eq.${email}&order=created_at.desc&limit=5`);
      if (!pro.length && !od.length && !ch.length) { await reply(`⚠️ User ${email} tidak ditemukan.`); return new Response("ok"); }
      let s = `🔍 PROFIL ${email}\n`;
      if (pro.length) {
        const exp = new Date(pro[0].expires_at);
        const sisa = Math.max(0, Math.ceil((exp - new Date()) / 86400000));
        s += `💎 Pro: AKTIF s.d. ${pro[0].expires_at.slice(0, 10)} (${sisa} hari lagi)\n`;
      } else s += "💎 Pro: tidak aktif\n";
      s += `💳 Order (${od.length}): ` + (od.length ? od.map((o) => `${o.code} Rp${o.amount} ${o.status}`).join(" · ") : "-") + "\n";
      if (ch.length) s += `💬 Chat terakhir:\n` + ch.map((c) => `• [${c.sender}] ${String(c.msg).slice(0, 50)}`).join("\n");
      await reply(s.slice(0, 4000));
      return new Response("ok");
    }

    // Perintah: /hapus <kode> -> batalin order pending
    if (lower.startsWith("/hapus ")) {
      const kode = text.split(/\s+/)[1].trim().toUpperCase();
      const od = await sb("GET", `/rest/v1/dm_orders?code=eq.${kode}`);
      if (!od.length) { await reply(`⚠️ Order ${kode} tidak ditemukan.`); return new Response("ok"); }
      if (od[0].status !== "pending") { await reply(`⚠️ Order ${kode} statusnya ${od[0].status} — cuma pending yang bisa dibatalin.`); return new Response("ok"); }
      await sb("PATCH", `/rest/v1/dm_orders?code=eq.${kode}`, { status: "cancelled" });
      await reply(`🗑️ Order ${kode} DIBATALKAN.`);
      return new Response("ok");
    }

    // Perintah: /cabut <email> -> cabut Pro
    if (lower.startsWith("/cabut ")) {
      const email = text.slice(7).trim().toLowerCase();
      const r = await sb("DELETE", `/rest/v1/pro_users?email=eq.${email}`);
      await reply(`⛔ Pro ${email} dicabut (kalau sebelumnya aktif).`);
      return new Response("ok");
    }

    // Perintah: /top -> 5 user paling aktif 7 hari
    if (lower === "/top" || lower.startsWith("/top ")) {
      const d7 = new Date(Date.now() - 7 * 86400000).toISOString();
      const ch = await sb("GET", `/rest/v1/dm_chat?created_at=gte.${d7}&select=email,sender`);
      const od = await sb("GET", `/rest/v1/dm_orders?created_at=gte.${d7}&select=email`);
      const cnt = {};
      for (const c of ch) if (c.sender === "user") cnt[c.email] = (cnt[c.email] ?? 0) + 2;
      for (const o of od) cnt[o.email] = (cnt[o.email] ?? 0) + 3;
      const top = Object.entries(cnt).sort((a, b) => b[1] - a[1]).slice(0, 5);
      await reply(top.length ? "📈 TOP user 7 hari:\n" + top.map(([e, n], i) => `${i + 1}. ${e} (skor ${n})`).join("\n") : "📉 Belum ada aktivitas user 7 hari terakhir.");
      return new Response("ok");
    }

    // Perintah: /jam -> jam paling ramai
    if (lower === "/jam") {
      const d7 = new Date(Date.now() - 7 * 86400000).toISOString();
      const v = await sb("GET", `/rest/v1/dm_visits?created_at=gte.${d7}&select=created_at`);
      if (!v.length) { await reply("📉 Belum ada data kunjungan."); return new Response("ok"); }
      const hist = new Array(24).fill(0);
      for (const x of v) hist[(new Date(x.created_at).getUTCHours() + 8) % 24]++;
      const h = hist.indexOf(Math.max(...hist));
      await reply(`🌙 Jam paling ramai (7 hari): *${String(h).padStart(2, "0")}:00 WIB* (${hist[h]} kunjungan)\nPasang konten/promo sebelum jam itu!`);
      return new Response("ok");
    }

    if (lower.startsWith("/")) {
      await reply("🤖 Perintah: /orders /ok /pro /cari /hapus /cabut /reply /broadcast /backup /ingat /reminders /top /jam /run — atau ngobrol suka-suka (bisa kirim foto 🤖 Perintah tersedia: /orders, /ok <kode>, /pro <email> <hari>, /reply <pesan>, /ingat <hari> <pesan>, /reminders, /broadcast <pesan>, /backup, /run <cmd> voice juga)");
      return new Response("ok");
    }

    // Pesan biasa -> AI (asisten pribadi serbaguna)
    const instr = "Kamu AI pribadi milik pemilik (Veey), diakses lewat Telegram. " +
      "Kamu BISA jawab apa pun: tanya umum, ide, hitung-hitungan, terjemahan, coding, resep, curhat — bukan cuma soal DuitMate. " +
      "Gaya: santai, singkat (maks 5 kalimat kecuali diminta detail), bahasa Indonesia, emoji secukupnya. " +
      "Konteks pemilik: pegang DuitMate (app keuangan PWA: transaksi, anggaran, tagihan, hutang-piutang, " +
      "Pro QRIS 7hr Rp5rb/30hr Rp15rb/90hr Rp35rb, feedback & chat user) — kalau ditanya soal itu, jawab paham. " +
      "Kamu TIDAK bisa eksekusi perintah/server; untuk aksi DuitMate arahkan ke perintah /orders, /ok, /pro, /reply, /broadcast, /backup, /ingat.";
    // AGENT loop: AI boleh minta aksi (maks 3 putaran) + memori chat
    let final = null;
    let hist = [];
    let repeatCount = 0;
    try {
      const rows = await sb("GET", "/rest/v1/dm_ai_hist?order=created_at.desc&limit=20");
      repeatCount = rows.filter((r) => r.role === "user" && String(r.content).trim().toLowerCase() === text.slice(0, 600).trim().toLowerCase()).length;
      hist = rows.reverse().map((r) => ({ role: r.role === "bot" ? "assistant" : "user", content: String(r.content).slice(0, 600) }));
    } catch (_e) { /* tabel belum ada */ }
    let sysPrompt = AGENT_TOOLS;
    if (repeatCount >= 2) {
      sysPrompt += `\n\nPENTING: Pemilik sudah nanya hal yang PERSIS sama ${repeatCount + 1} kali! Kasih reaksi males/kesel yang lucu dulu (misal "😅 loh, ini yang ketiga kali nanya..." atau "😑 nanya mulu, tapi oke deh"), TAPI jawabannya tetap benar dan lengkap. Jangan sungkan minta dia berhenti nanya hal yang sama kalau udah >3 kali.`;
    }
    let convo = [
      { role: "system", content: sysPrompt },
      ...hist,
      { role: "user", content: text.slice(0, 1200) },
    ];
    for (let i = 0; i < 3; i++) {
      const out = await aiMsgs(convo);
      if (!out) break;
      const mm = out.match(/\{[^{}]*"aksi"[^{}]*\}/);
      if (!mm) { final = out; break; }
      let req2 = null;
      try { req2 = JSON.parse(mm[0]); } catch (_e) { final = out; break; }
      const hasil = await execAksi(req2);
      convo = [...convo, { role: "assistant", content: mm[0] }, { role: "user", content: "Hasil aksi: " + hasil }];
    }
    const r = final ?? await ai(instr, convo.slice(1).map((c) => (c.role === "user" ? "Pemilik: " : "Kamu: ") + c.content).join("\n") + "\n\nLanjuti percakapan ini secara natural, jawab pesan terakhir.");
    try {
      await sb("POST", "/rest/v1/dm_ai_hist", { role: "user", content: text.slice(0, 600) });
      await sb("POST", "/rest/v1/dm_ai_hist", { role: "bot", content: String(r ?? "").slice(0, 600) });
    } catch (_e) { /* memori opsional */ }
    await reply(r ?? "🤖 AI lagi error, coba lagi nanti. Perintah tetap jalan: /orders, /ok, /pro, /reply.");
    return new Response("ok");
  } catch (_e) {
    return new Response("ok");
  }
});
