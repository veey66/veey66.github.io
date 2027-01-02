#!/usr/bin/env python3
"""Admin DuitMate via GitHub Actions: balas feedback / aktifkan Pro / cek semua."""
import os, json, re, datetime, urllib.request, urllib.error

URL = os.environ["SB_URL"]; KEY = os.environ["SB_KEY"].strip()
if not KEY.startswith("eyJ"):
    raise SystemExit("Secret SUPABASE_SERVICE_KEY belum terpasang / salah (harus diawali 'eyJ...'). Cek Settings > Secrets and variables > Actions.")
AKSI = os.environ["AKSI"]; EMAIL = os.environ.get("EMAIL", "").strip().lower()
HARI = int(os.environ.get("HARI") or "30")
H = {"apikey": KEY, "Authorization": f"Bearer {KEY}", "Content-Type": "application/json"}


def req(method, path, body=None, headers=None):
    r = urllib.request.Request(
        URL + path, method=method,
        data=json.dumps(body).encode() if body else None,
        headers=headers or H)
    try:
        with urllib.request.urlopen(r) as res:
            raw = res.read().decode()
            return json.loads(raw) if raw else []
    except urllib.error.HTTPError as e:
        print("  WARN HTTP", e.code, e.read().decode()[:200])
        return []


def auto_reply(msg):
    m = (msg or "").lower()
    T = "— Tim DuitMate"
    is_bug = bool(re.search(r"error|eror|bug|gagal|rusak|salah|crash|tidak bisa", m))
    # Coba AI dulu: Tech AI -> neoxr -> template
    tkey = os.environ.get("TECH_AI_API_KEY", "").strip()
    aix = os.environ.get("AIX_APIKEY", "").strip()
    kind = ("pelaporan bug/error - minta detail langkah dan device (HP/PC, APK/Chrome), status tetap ditangani"
            if is_bug else "masukan/sapaan biasa - jawab sesuai isinya dengan hangat")
    sys_p = ("Kamu mewakili Tim DuitMate (aplikasi keuangan PWA). Tulis balasan feedback: santai, "
             f"maks 2 kalimat, bahasa Indonesia + emoji, akhiri '- Tim DuitMate'. Jenis feedback: {kind}.")
    try:
        if tkey:
            body = json.dumps({"model": "cf:llama-3.3-70b", "messages": [
                {"role": "system", "content": sys_p},
                {"role": "user", "content": msg[:300]}]}).encode()
            r = urllib.request.Request("https://tech-ai.sbs/api/v1/chat/completions", data=body,
                headers={"Authorization": f"Bearer {tkey}", "Content-Type": "application/json",
                         "User-Agent": "Mozilla/5.0"})
            with urllib.request.urlopen(r, timeout=60) as res:
                d = json.loads(res.read().decode())
                txt = d.get("choices", [{}])[0].get("message", {}).get("content", "").strip()
                lines = [l for l in txt.splitlines()
                         if not l.strip().startswith(">") and "AI Agent by" not in l and "tech-ai.sbs" not in l]
                txt = "\n".join(lines).strip()
                if txt:
                    return txt[:280], ("new" if is_bug else "done")
        if aix:
            from urllib.parse import quote
            q = sys_p + "\nIsi feedback: " + msg[:200]
            with urllib.request.urlopen(urllib.request.Request(
                    f"https://api.neoxr.eu/api/deepseek?q={quote(q)}&apikey={aix}",
                    headers={"User-Agent": "Mozilla/5.0 (Linux; Android 13)"}), timeout=45) as res:
                d = json.loads(res.read().decode())
                if d.get("status") and d["data"].get("message"):
                    return d["data"]["message"].strip()[:280], ("new" if is_bug else "done")
    except Exception as e:
        print("  (AI gagal, pakai template:", str(e)[:60], ")")
    if is_bug:
        return ("Terima kasih laporannya! Bisa tulis detailnya: langkah yang kamu lakukan "
                "+ jenis device (HP/PC, APK/Chrome)? Langsung kucek " + T, "new")
    if re.search(r"halo|hai|hello|pengguna baru|gabung|daftar", m):
        return ("Halo! Selamat datang di DuitMate 😄 Mulai catat transaksi pertamamu di tab +, "
                "dan hubungkan Cloud Sync di tab Akun biar datanya aman " + T, "done")
    if re.search(r"apa yang baru|update|versi|fitur baru", m):
        return ("Baru: login kode Gmail, tampilan premium, rekap tahunan, anggaran kategori, "
                "kalender arus kas, scan struk, dan banyak lagi! Detail di changelog di app 😄 " + T, "done")
    if re.search(r"langgan|pro\b|harga|premium|vip|beli|upgrade", m):
        return ("Buka tab Akun → Kelola Langganan → pilih paket Pro (7 hari Rp5.000 / "
                "30 hari Rp15.000 / 90 hari Rp35.000) via QRIS ✨ " + T, "done")
    if re.search(r"gratis|bebas|free", m):
        return ("Betul, DuitMate gratis untuk fitur dasar 🆓 Pro opsional untuk fitur premium " + T, "done")
    return ("Makasih banyak masukannya! 🙏 Akan ditimbang untuk pengembangan berikutnya " + T, "done")


if AKSI == "balas-chat":
    if not EMAIL or not os.environ.get("PESAN", "").strip():
        raise SystemExit("Isi input 'email' dan 'pesan' dulu!")
    pesan = os.environ["PESAN"].strip()[:500]
    req("POST", "/rest/v1/dm_chat",
        {"email": EMAIL, "sender": "owner", "msg": pesan, "handled": True})
    req("PATCH", f"/rest/v1/dm_chat?email=eq.{EMAIL}&sender=eq.user&handled=eq.false",
        {"handled": True})
    print(f"OK balasan terkirim ke {EMAIL}: {pesan[:80]}")

if AKSI in ("balas-feedback", "cek-semua"):
    fb = req("GET", "/rest/v1/dm_feedback?status=eq.new&order=created_at.asc")
    print(f"Feedback baru: {len(fb)}")
    for r in fb:
        reply, st = auto_reply(r.get("msg", ""))
        body = {"reply": reply}
        if st == "done":
            body["status"] = "done"
        req("PATCH", f"/rest/v1/dm_feedback?id=eq.{r['id']}", body)
        tag = "done" if st == "done" else "NEW (bug)"
        print(f"  - {r['email']}: {r['msg'][:40]} -> {tag}")
    if AKSI == "balas-feedback" and not fb:
        print("  (tidak ada feedback baru)")

if AKSI == "aktifkan-pro":
    if not EMAIL:
        raise SystemExit("Isi input 'email' dulu!")
    now = datetime.datetime.now(datetime.timezone.utc)
    old = req("GET", f"/rest/v1/pro_users?email=eq.{EMAIL}")
    base = now
    if old and old[0].get("expires_at"):
        try:
            d = datetime.datetime.fromisoformat(old[0]["expires_at"].replace("+00:00", "+00:00"))
            if d > now:
                base = d  # perpanjang dari sisa yang masih aktif
        except Exception:
            pass
    exp = (base + datetime.timedelta(days=HARI)).strftime("%Y-%m-%dT%H:%M:%SZ")
    req("POST", "/rest/v1/pro_users",
        {"email": EMAIL, "plan": "pro", "expires_at": exp},
        {**H, "Prefer": "resolution=merge-duplicates,return=representation"})
    print(f"OK {EMAIL} -> Pro aktif sampai {exp} (+{HARI} hari)")

if AKSI == "cek-semua":
    pro = req("GET", "/rest/v1/pro_users?order=expires_at.desc")
    print(f"\nUser Pro: {len(pro)}")
    for r in pro:
        print(f"  {r['email']}: sampai {str(r.get('expires_at'))[:10]}")
    od = req("GET", "/rest/v1/dm_orders?status=eq.pending&order=created_at.desc")
    print(f"\nOrder pending: {len(od)}")
    for r in od:
        print(f"  {r['code']} {r['email']} Rp{r['amount']} ({str(r['created_at'])[:10]})")
