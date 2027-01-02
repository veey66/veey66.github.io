// Supabase Edge Function: notify — pusat notifikasi & laporan DuitMate.
// Dipanggil pg_cron:
//   */15 * * * *  -> notifikasi rutin (chat/feedback/order/pro/uptime/actions/reminder/lambat)
//   0 1 * * *     -> ?mode=report  (laporan harian 09:00 WIB)
//   0 1 * * 1     -> ?mode=weekly  (rekap mingguan Senin 09:00 WIB)
// Env: SUPABASE_SERVICE_ROLE_KEY & SUPABASE_URL otomatis; TG_BOT_TOKEN manual.
// State anti-spam di tabel notify_state (id=1). Reminder di tabel dm_reminders.

const SB_URL = Deno.env.get("SUPABASE_URL") ?? "https://kpijxagnouapywulhknr.supabase.co";
const SB_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? Deno.env.get("SUPABASE_SERVICE_KEY") ?? "";
const TG_TOKEN = Deno.env.get("TG_BOT_TOKEN") ?? "";
const OWNER = 5532487749;

const H = { apikey: SB_KEY, Authorization: `Bearer ${SB_KEY}`, "Content-Type": "application/json" };

async function sb(method, path, body, extra) {
  const r = await fetch(SB_URL + path, {
    method,
    headers: extra ? { ...H, ...extra } : H,
    body: body ? JSON.stringify(body) : undefined,
  });
  const raw = await r.text();
  return raw ? JSON.parse(raw) : [];
}

async function tgSend(text) {
  await fetch(`https://api.telegram.org/bot${TG_TOKEN}/sendMessage`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ chat_id: OWNER, text: String(text).slice(0, 4000) }),
  });
}

async function getState() {
  const rows = await sb("GET", "/rest/v1/notify_state?id=eq.1&select=data");
  return (rows?.[0]?.data) ?? { feedback_ids: [], order_codes: [], pro_warned: [], up: true, warned_fb: [], warned_od: [], gh_fail: false };
}

async function saveState(state) {
  await sb("POST", "/rest/v1/notify_state",
    { id: 1, data: state, updated_at: new Date().toISOString() },
    { Prefer: "resolution=merge-duplicates" });
}

const BUG_RE = /error|eror|bug|gagal|rusak|salah|crash|tidak bisa/i;

// ===== auto-balas order baru + tugas umum =====
async function newOrderNotify(state, msgs, od, label) {
  const known = new Set(state.order_codes);
  const newOd = od.filter((r) => !known.has(r.code));
  if (newOd.length) {
    const lines = newOd.slice(0, 10).map((r) =>
      `• ${r.code} | ${r.email ?? "?"} | Rp${r.amount ?? "?"} | ${String(r.created_at).slice(5, 16).replace("T", " ")}`);
    msgs.push(label + ":\n" + lines.join("\n") + "\nKonfirmasi via bot: /ok <kode>");
    state.order_codes = [...state.order_codes, ...newOd.map((r) => r.code)].slice(-200);
    // 6. Auto-balas: bot chat user langsung
    for (const r of newOd) {
      if (r.email) {
        try {
          await sb("POST", "/rest/v1/dm_chat", {
            email: r.email, sender: "owner",
            msg: `Terima kasih pesanannya! 🙏 Order ${r.code} (Rp${r.amount}) kami terima. Pro kamu akan aktif otomatis setelah pembayaran dikonfirmasi admin. — Tim DuitMate`,
            handled: true,
          });
        } catch (e) { console.log("autobales err", e); }
      }
    }
  }
}

// ===== mode saweria: cuma notif order pending baru =====
async function saweriaOnly(state, msgs) {
  try {
    const od = await sb("GET", "/rest/v1/dm_orders?status=eq.pending&order=created_at.desc&limit=20");
    await newOrderNotify(state, msgs, od, "💳 Order pending (Siapin Pro-nya!)");
  } catch (e) { console.log("saweria err", e); }
}

// ===== cek rutin (tiap 15 menit) =====
async function routine(state, msgs) {
  // 1. Chat user baru
  try {
    const chats = await sb("GET", "/rest/v1/dm_chat?sender=eq.user&handled=eq.false&order=created_at.asc");
    if (chats.length) {
      const lines = chats.map((r) =>
        `• ${String(r.created_at).slice(5, 16).replace("T", " ")} | ${r.email ?? "?"} | ${String(r.msg ?? "").slice(0, 80)}`);
      msgs.push("💬 Chat baru di DuitMate:\n" + lines.join("\n") + "\n(balas via bot: /reply <pesan>)");
      for (const r of chats) await sb("PATCH", `/rest/v1/dm_chat?id=eq.${r.id}`, { handled: true });
    }
  } catch (e) { console.log("chat err", e); }

  // 2. Feedback baru
  try {
    const fb = await sb("GET", "/rest/v1/dm_feedback?status=eq.new&order=created_at.desc&limit=20");
    const known = new Set(state.feedback_ids);
    const newFb = fb.filter((r) => !known.has(String(r.id)));
    if (newFb.length) {
      const lines = newFb.slice(0, 10).map((r) =>
        `• ${String(r.created_at).slice(5, 16).replace("T", " ")} | ${r.email ?? "?"} | ${String(r.msg ?? "").slice(0, 60)}`);
      msgs.push("📬 Feedback baru:\n" + lines.join("\n"));
      state.feedback_ids = [...state.feedback_ids, ...newFb.map((r) => String(r.id))].slice(-200);
    }
  } catch (e) { console.log("feedback err", e); }

  // 3. Order pending baru + auto-balas ke user
  try {
    const od = await sb("GET", "/rest/v1/dm_orders?status=eq.pending&order=created_at.desc&limit=20");
    await newOrderNotify(state, msgs, od, "💳 Order pending (Siapin Pro-nya!)");
  } catch (e) { console.log("order err", e); }

  // 3b. Alarm income drop: 7 hari tanpa order paid
  try {
    const d7 = new Date(Date.now() - 7 * 86400000).toISOString();
    const paid = await sb("GET", `/rest/v1/dm_orders?status=eq.paid&created_at=gte.${d7}&select=id`);
    if (paid.length === 0 && !state.income_drop) {
      msgs.push("📉 ALARM: 7 hari terakhir nggak ada order PAID sama sekali!\nSaatnya nge-promo — share app ke grup WA/medsos, atau bikin konten baru. Semangat! 💪");
      state.income_drop = true;
    } else if (paid.length > 0 && state.income_drop) {
      msgs.push("🎉 Income balik normal — ada order paid dalam 7 hari terakhir!");
      state.income_drop = false;
    }
  } catch (e) { console.log("drop err", e); }

  // 4. User Pro hampir habis (<2 hari)
  try {
    const pro = await sb("GET", "/rest/v1/pro_users?order=expires_at.asc&limit=50");
    const warned = new Set(state.pro_warned);
    const soon = [];
    for (const r of pro) {
      const exp = new Date(r.expires_at);
      if (!isNaN(exp.getTime()) && Date.now() < exp.getTime() && exp.getTime() - Date.now() < 2 * 86400000) {
        const key = `${r.email}|${String(r.expires_at).slice(0, 10)}`;
        if (!warned.has(key)) {
          soon.push(`• ${r.email} habis ${String(r.expires_at).slice(0, 10)}`);
          state.pro_warned.push(key);
        }
      }
    }
    state.pro_warned = state.pro_warned.slice(-100);
    if (soon.length) msgs.push("⏳ Pro hampir habis:\n" + soon.join("\n") + "\n(aktifkan via bot: /pro <email> <hari>)");
  } catch (e) { console.log("pro err", e); }

  // 5. Website down / pulih
  try {
    const r = await fetch("https://veey66.github.io/", { signal: AbortSignal.timeout(20000) });
    const body = await r.text();
    const up = r.status === 200 && body.includes("DuitMate");
    if (up !== state.up) {
      msgs.push(up ? "✅ Website DuitMate PULIH — online lagi!" : "🔴 WEBSITE DOWN! https://veey66.github.io tidak merespons.");
      state.up = up;
    }
  } catch (_e) {
    if (state.up) { msgs.push("🔴 WEBSITE DOWN! https://veey66.github.io tidak merespons."); state.up = false; }
  }

  // 6. Feedback bug nanggung (>24 jam masih new)
  try {
    const fb = await sb("GET", "/rest/v1/dm_feedback?status=eq.new&order=created_at.asc&limit=50");
    const warned = new Set(state.warned_fb);
    const stuck = fb.filter((r) => BUG_RE.test(r.msg ?? "") && Date.now() - new Date(r.created_at).getTime() > 86400000);
    const lines = [];
    for (const r of stuck) {
      if (!warned.has(String(r.id))) {
        lines.push(`• ${r.email ?? "?"} (${String(r.created_at).slice(5, 16)}): ${String(r.msg).slice(0, 50)}`);
        state.warned_fb.push(String(r.id));
      }
    }
    state.warned_fb = state.warned_fb.slice(-100);
    if (lines.length) msgs.push("🐛 Feedback BUG nanggung >24 jam (jangan dilupa!):\n" + lines.join("\n"));
  } catch (e) { console.log("stuck fb err", e); }

  // 7. Order pending menggantung >3 hari
  try {
    const od = await sb("GET", "/rest/v1/dm_orders?status=eq.pending&order=created_at.asc&limit=50");
    const warned = new Set(state.warned_od);
    const lines = [];
    for (const r of od) {
      if (Date.now() - new Date(r.created_at).getTime() > 3 * 86400000 && !warned.has(r.code)) {
        lines.push(`• ${r.code} | ${r.email ?? "?"} | Rp${r.amount ?? "?"} (${String(r.created_at).slice(0, 10)})`);
        state.warned_od.push(r.code);
      }
    }
    state.warned_od = state.warned_od.slice(-100);
    if (lines.length) msgs.push("🕰️ Order pending >3 hari (bayar belum? batalin?):\n" + lines.join("\n"));
  } catch (e) { console.log("stuck od err", e); }

  // 8. GitHub Actions gagal (uptime/notify workflow)
  try {
    const r = await fetch("https://api.github.com/repos/veey66/veey66.github.io/actions/runs?per_page=5", {
      headers: { "User-Agent": "duitmate-notify", "Accept": "application/vnd.github+json" },
      signal: AbortSignal.timeout(20000),
    });
    if (r.ok) {
      const d = await r.json();
      const fail = (d.workflow_runs ?? []).some((w) => w.conclusion === "failure" && w.name !== "pages build and deployment");
      if (fail && !state.gh_fail) msgs.push("⚠️ Ada GitHub Actions yang GAGAL — cek: https://github.com/veey66/veey66.github.io/actions");
      state.gh_fail = fail;
    }
  } catch (_e) { /* API limit -> abaikan */ }

  // 9. Reminder jatuh tempo
  try {
    const rem = await sb("GET", "/rest/v1/dm_reminders?done=eq.false&due_at=lte." + new Date().toISOString());
    if (rem.length) {
      const lines = rem.map((r) => `⏰ ${r.text} (jatuh tempo ${String(r.due_at).slice(0, 10)})`);
      msgs.push("📋 PENGINGAT:\n" + lines.join("\n"));
      for (const r of rem) await sb("PATCH", `/rest/v1/dm_reminders?id=eq.${r.id}`, { done: true });
    }
  } catch (e) { console.log("reminder err", e); }
}

// ===== laporan harian (09:00 WIB) =====
async function report(state, msgs) {
  const now = Date.now();
  const d24 = new Date(now - 86400000).toISOString();
  const d48 = new Date(now - 2 * 86400000).toISOString();
  try {
    const vis = await sb("GET", `/rest/v1/dm_visits?created_at=gte.${d24}&select=id`);
    const visPrev = await sb("GET", `/rest/v1/dm_visits?created_at=gte.${d48}&created_at=lt.${d24}&select=id`);
    const fb = await sb("GET", `/rest/v1/dm_feedback?created_at=gte.${d24}&select=id,msg,status`);
    const ch = await sb("GET", `/rest/v1/dm_chat?sender=eq.user&created_at=gte.${d24}&select=id`);
    const od = await sb("GET", "/rest/v1/dm_orders?status=eq.pending&select=code");
    const pro = await sb("GET", "/rest/v1/pro_users?select=email");
    const grow = visPrev.length ? Math.round(((vis.length - visPrev.length) / visPrev.length) * 100) : null;
    const bugs = fb.filter((r) => BUG_RE.test(r.msg ?? "")).length;
    const spike = vis.length > visPrev.length * 2 && vis.length >= 20;
    // jam paling ramai (7 hari terakhir, waktu WIB)
    let busy = "";
    try {
      const d7 = new Date(now - 7 * 86400000).toISOString();
      const v7 = await sb("GET", `/rest/v1/dm_visits?created_at=gte.${d7}&select=created_at`);
      const hist = new Array(24).fill(0);
      for (const v of v7) hist[(new Date(v.created_at).getUTCHours() + 8) % 24]++;
      const h = hist.indexOf(Math.max(...hist));
      if (Math.max(...hist) > 0) busy = `\n🌙 Jam paling ramai (7 hari): ${String(h).padStart(2, "0")}:00 WIB — pasang konten sebelum jam itu!`;
    } catch (e) { console.log("busy err", e); }
    msgs.push(
      "📊 LAPORAN HARIAN DuitMate\n" +
      `👥 Kunjungan 24 jam: ${vis.length}` + (grow !== null ? ` (${grow >= 0 ? "+" : ""}${grow}% dari kemarin)` : "") + (spike ? " 🔥 RAMAI!" : "") + "\n" +
      `💬 Chat baru: ${ch.length}\n📬 Feedback baru: ${fb.length}${bugs ? ` (${bugs} bug! 🐛)` : ""}\n` +
      `💳 Order pending: ${od.length}\n💎 User Pro aktif: ${pro.length}` + busy + "\n\n" +
      "Semangat ngelola! 🚀"
    );
  } catch (e) { console.log("report err", e); }
}

// ===== rekap mingguan (Senin 09:00 WIB) =====
async function weekly(msgs) {
  const now = Date.now();
  const d7 = new Date(now - 7 * 86400000).toISOString();
  try {
    const vis = await sb("GET", `/rest/v1/dm_visits?created_at=gte.${d7}&select=id`);
    const fb = await sb("GET", `/rest/v1/dm_feedback?created_at=gte.${d7}&select=id`);
    const ch = await sb("GET", `/rest/v1/dm_chat?sender=eq.user&created_at=gte.${d7}&select=id`);
    const od = await sb("GET", `/rest/v1/dm_orders?created_at=gte.${d7}&status=eq.paid&select=id,amount`);
    const income = od.reduce((a, r) => a + (parseInt(r.amount) || 0), 0);
    msgs.push(
      "📈 REKAP MINGGUAN DuitMate\n" +
      `👥 Kunjungan: ${vis.length}\n📬 Feedback: ${fb.length}\n💬 Chat: ${ch.length}\n` +
      `💳 Order paid: ${od.length} (Rp${income.toLocaleString("id-ID")})\n\n` +
      "Mantap terus! 💪"
    );
  } catch (e) { console.log("weekly err", e); }
}

// ===== backup database (kirim file JSON ke bot) =====
async function backup(msgs) {
  try {
    const tables = ["dm_feedback", "dm_chat", "dm_orders", "pro_users", "dm_broadcast", "dm_reminders", "notify_state"];
    const dump = { backup_at: new Date().toISOString(), tables: {} };
    for (const t of tables) {
      try { dump.tables[t] = await sb("GET", `/rest/v1/${t}?limit=5000`); }
      catch (e) { dump.tables[t] = { error: String(e).slice(0, 80) }; }
    }
    const fname = "duitmate-backup-" + new Date().toISOString().slice(0, 10) + ".json";
    const fd = new FormData();
    fd.append("chat_id", String(OWNER));
    fd.append("caption", "🗄️ Backup database DuitMate (otomatis)");
    fd.append("document", new Blob([JSON.stringify(dump)], { type: "application/json" }), fname);
    const r = await fetch(`https://api.telegram.org/bot${TG_TOKEN}/sendDocument`, { method: "POST", body: fd });
    if (r.ok) msgs.__sent_document = true;
    else console.log("backup tg err", await r.text());
  } catch (e) { console.log("backup err", e); }
}

// ===== laporan bulanan (tanggal 1) =====
async function monthly(msgs) {
  const now = Date.now();
  const d30 = new Date(now - 30 * 86400000).toISOString();
  const d60 = new Date(now - 60 * 86400000).toISOString();
  try {
    const vis = await sb("GET", `/rest/v1/dm_visits?created_at=gte.${d30}&select=id`);
    const visPrev = await sb("GET", `/rest/v1/dm_visits?created_at=gte.${d60}&created_at=lt.${d30}&select=id`);
    const od = await sb("GET", `/rest/v1/dm_orders?created_at=gte.${d30}&status=eq.paid&select=id,amount`);
    const odPrev = await sb("GET", `/rest/v1/dm_orders?created_at=gte.${d60}&created_at=lt.${d30}&status=eq.paid&select=id,amount`);
    const inc = od.reduce((a, r) => a + (parseInt(r.amount) || 0), 0);
    const incPrev = odPrev.reduce((a, r) => a + (parseInt(r.amount) || 0), 0);
    const pro = await sb("GET", "/rest/v1/pro_users?select=email");
    const grow = visPrev.length ? Math.round(((vis.length - visPrev.length) / visPrev.length) * 100) : null;
    msgs.push(
      "📅 LAPORAN BULANAN DuitMate (30 hari)\n" +
      `👥 Kunjungan: ${vis.length}` + (grow !== null ? ` (${grow >= 0 ? "+" : ""}${grow}% dari bulan lalu)` : "") + "\n" +
      `💰 Income: Rp${inc.toLocaleString("id-ID")} (bulan lalu: Rp${incPrev.toLocaleString("id-ID")})\n` +
      `💳 Order paid: ${od.length} (bulan lalu: ${odPrev.length})\n` +
      `💎 Total user Pro: ${pro.length}\n\n` +
      (inc > incPrev ? "📈 Naik terus, pertahankan! 💪" : "📉 Turun dikit — coba konten baru atau promo! 🔥")
    );
  } catch (e) { console.log("monthly err", e); }
}

Deno.serve(async (req) => {
  const url = new URL(req.url);
  if (url.searchParams.get("debug") === "1") {
    let q = "ok";
    try {
      const t = await sb("GET", "/rest/v1/dm_chat?select=id&limit=1");
      q = `rows=${t.length}`;
    } catch (e) { q = "err " + String(e).slice(0, 120); }
    return new Response(JSON.stringify({
      sb_key_len: SB_KEY.length, tg_len: TG_TOKEN.length, query: q,
    }), { headers: { "Content-Type": "application/json" } });
  }

  const state = await getState();
  const msgs = [];
  const mode = url.searchParams.get("mode") ?? "";

  if (mode === "report") await report(state, msgs);
  else if (mode === "weekly") await weekly(msgs);
  else if (mode === "monthly") await monthly(msgs);
  else if (mode === "backup") await backup(msgs);
  else await routine(state, msgs); // bot tetap dapat semua notifikasi

  if (msgs.__sent_document) {
    await saveState(state);
    return new Response("backup sent");
  }

  if (msgs.length) {
    for (const m of msgs) {
      try { await tgSend(m); } catch (e) { console.log("tg err", e); }
    }
    await saveState(state);
    return new Response(`sent ${msgs.length}`);
  }
  return new Response("nothing");
});
