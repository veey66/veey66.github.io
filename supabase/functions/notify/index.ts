// Supabase Edge Function: notify
// Notifikasi DuitMate -> bot Telegram pemilik. Dipanggil pg_cron tiap 15 menit.
// Env secrets: SUPABASE_SERVICE_KEY, TG_BOT_TOKEN, TECH_AI_API_KEY. Verify JWT OFF.
// State anti-spam disimpan di tabel notify_state (id=1, data jsonb).

// Env: SUPABASE_SERVICE_ROLE_KEY & SUPABASE_URL otomatis dari Supabase.
// Manual (Secrets project-level): TG_BOT_TOKEN, TECH_AI_API_KEY.

const SB_URL = Deno.env.get("SUPABASE_URL") ?? "https://kpijxagnouapywulhknr.supabase.co";
const SB_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? Deno.env.get("SUPABASE_SERVICE_KEY") ?? "";
const TG_TOKEN = Deno.env.get("TG_BOT_TOKEN") ?? "";
const AIX = Deno.env.get("TECH_AI_API_KEY") ?? "";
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
  return (rows?.[0]?.data) ?? { feedback_ids: [], order_codes: [], pro_warned: [], up: true };
}

async function saveState(state) {
  await sb("POST", "/rest/v1/notify_state",
    { id: 1, data: state, updated_at: new Date().toISOString() },
    { Prefer: "resolution=merge-duplicates" });
}

Deno.serve(async (req) => {
  // mode diagnosa: ?debug=1 -> lapor status env + tes query
  const url = new URL(req.url);
  if (url.searchParams.get("debug") === "1") {
    const diag: Record<string, unknown> = {
      sb_key_len: (Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "").length,
      sb_key_alt_len: (Deno.env.get("SUPABASE_SERVICE_KEY") ?? "").length,
      sb_url: Deno.env.get("SUPABASE_URL") ?? "-",
      tg_len: (Deno.env.get("TG_BOT_TOKEN") ?? "").length,
      aix_len: (Deno.env.get("TECH_AI_API_KEY") ?? "").length,
    };
    try {
      const rows = await sb("GET", "/rest/v1/dm_chat?select=id&limit=1");
      diag.query_ok = true;
      diag.rows = rows.length;
    } catch (e) {
      diag.query_ok = false;
      diag.query_err = String(e).slice(0, 200);
    }
    return new Response(JSON.stringify(diag), { headers: { "Content-Type": "application/json" } });
  }
  const state = await getState();
  const msgs = [];
  const now = new Date();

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

  // 3. Order pending baru
  try {
    const od = await sb("GET", "/rest/v1/dm_orders?status=eq.pending&order=created_at.desc&limit=20");
    const known = new Set(state.order_codes);
    const newOd = od.filter((r) => !known.has(r.code));
    if (newOd.length) {
      const lines = newOd.slice(0, 10).map((r) =>
        `• ${r.code} | ${r.email ?? "?"} | Rp${r.amount ?? "?"} | ${String(r.created_at).slice(5, 16).replace("T", " ")}`);
      msgs.push("💳 Order pending (Siapin Pro-nya!):\n" + lines.join("\n") + "\nKonfirmasi via bot: /ok <kode>");
      state.order_codes = [...state.order_codes, ...newOd.map((r) => r.code)].slice(-200);
    }
  } catch (e) { console.log("order err", e); }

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

  if (!msgs.length) return new Response("nothing");
  for (const m of msgs) {
    try { await tgSend(m); } catch (e) { console.log("tg err", e); }
  }
  await saveState(state);
  return new Response(`sent ${msgs.length}`);
});
