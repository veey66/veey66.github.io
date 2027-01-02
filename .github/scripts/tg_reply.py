#!/usr/bin/env python3
"""Jembatan balasan: pesan Telegram pemilik -> chat DuitMate (jalan di GitHub Actions).
Perintah: /pro <email> <hari> = aktifkan Pro. Offset di .github/tg_offset.txt."""
import os, json, subprocess, urllib.request, urllib.parse, urllib.error
from datetime import timedelta

URL = os.environ["SB_URL"]; KEY = os.environ["SB_KEY"].strip()
TG = os.environ["TG_BOT_TOKEN"].strip(); CID = os.environ["TG_CHAT_ID"].strip()
OFF_FILE = ".github/tg_offset.txt"
H = {"apikey": KEY, "Authorization": f"Bearer {KEY}", "Content-Type": "application/json"}


def sb(method, path, body=None):
    r = urllib.request.Request(URL + path, method=method,
        data=json.dumps(body).encode() if body else None, headers=H)
    with urllib.request.urlopen(r) as res:
        raw = res.read().decode()
        return json.loads(raw) if raw else []


def tg(method, params):
    data = urllib.parse.urlencode(params).encode()
    with urllib.request.urlopen(f"https://api.telegram.org/bot{TG}/{method}", data=data) as res:
        return json.loads(res.read().decode())


offset = 0
if os.path.exists(OFF_FILE):
    try:
        offset = int(open(OFF_FILE).read().strip() or 0)
    except ValueError:
        offset = 0

up = tg("getUpdates", {"offset": offset, "timeout": 0})
if not up.get("ok"):
    raise SystemExit(f"getUpdates error: {up}")
updates = [u for u in up.get("result", [])
           if (u.get("message") or {}).get("text")
           and u["message"]["chat"]["id"] == int(CID)]

if not updates:
    raise SystemExit(0)  # tidak ada pesan baru -> diam

for u in updates:
    text = u["message"]["text"].strip()[:500]

    # Perintah tak dikenal (diawali / tapi bukan /pro /orders /ok) -> abaikan
    if text.startswith("/") and not any(text.lower().startswith(c) for c in ("/pro", "/orders", "/ok")):
        continue

    # Perintah: /orders = daftar order pending
    if text.lower().startswith("/orders"):
        od = sb("GET", "/rest/v1/dm_orders?status=eq.pending&order=created_at.desc&limit=10")
        if not od:
            tg("sendMessage", {"chat_id": CID, "text": "✅ Tidak ada order pending."})
        else:
            lines = ["💳 Order pending:"]
            for r in od:
                t = str(r.get("created_at", ""))[5:16].replace("T", " ")
                lines.append(f"• {r['code']} | {r.get('email','?')} | Rp{r.get('amount','?')} | {t}")
            lines.append("\nKonfirmasi: /ok <kode>")
            tg("sendMessage", {"chat_id": CID, "text": "\n".join(lines)})
        continue

    # Perintah: /ok <kode> = konfirmasi order -> aktifkan Pro sesuai nominal
    if text.lower().startswith("/ok "):
        kode = text.split()[1].strip().upper()
        od = sb("GET", f"/rest/v1/dm_orders?code=eq.{kode}")
        if not od:
            tg("sendMessage", {"chat_id": CID, "text": f"⚠️ Order {kode} tidak ditemukan."})
            continue
        o = od[0]
        if o.get("status") != "pending":
            tg("sendMessage", {"chat_id": CID, "text": f"⚠️ Order {kode} statusnya {o.get('status')} (bukan pending)."})
            continue
        amount = int(o.get("amount") or 0)
        hari = 30 if amount <= 15000 else (90 if amount <= 35000 else 7)
        email = o.get("email", "").lower().strip()
        from datetime import datetime as dt, timezone as tz
        n = dt.now(tz.utc); base = n
        old = sb("GET", f"/rest/v1/pro_users?email=eq.{email}")
        if old and old[0].get("expires_at"):
            try:
                d = dt.fromisoformat(str(old[0]["expires_at"]).replace(" ", "T"))
                if d.tzinfo is None: d = d.replace(tzinfo=tz.utc)
                if d > n: base = d
            except Exception: pass
        exp = (base + timedelta(days=hari)).strftime("%Y-%m-%dT%H:%M:%SZ")
        sb("POST", "/rest/v1/pro_users", {"email": email, "plan": "pro", "expires_at": exp},
           {"apikey": KEY, "Authorization": f"Bearer {KEY}", "Content-Type": "application/json",
            "Prefer": "resolution=merge-duplicates,return=representation"})
        sb("PATCH", f"/rest/v1/dm_orders?code=eq.{kode}", {"status": "paid"})
        tg("sendMessage", {"chat_id": CID, "text": f"💎 {email} -> Pro +{hari} hari (sampai {exp[:10]})\nOrder {kode}: paid ✅"})
        continue

    # Perintah aktivasi Pro: /pro <email> <hari>
    if text.lower().startswith("/pro"):
        parts = text.split()
        if len(parts) < 2:
            tg("sendMessage", {"chat_id": CID, "text": "⚠️ Format: /pro <email> <hari>\nContoh: /pro onlyova@gmail.com 30"})
            continue
        email = parts[1].lower().strip()
        hari = int(parts[2]) if len(parts) > 2 and parts[2].isdigit() else 30
        from datetime import datetime as dt, timezone as tz
        n = dt.now(tz.utc); base = n
        old = sb("GET", f"/rest/v1/pro_users?email=eq.{email}")
        if old and old[0].get("expires_at"):
            try:
                d = dt.fromisoformat(str(old[0]["expires_at"]).replace(" ", "T"))
                if d.tzinfo is None: d = d.replace(tzinfo=tz.utc)
                if d > n: base = d
            except Exception: pass
        exp = (base + timedelta(days=hari)).strftime("%Y-%m-%dT%H:%M:%SZ")
        sb("POST", "/rest/v1/pro_users", {"email": email, "plan": "pro", "expires_at": exp},
           {"apikey": KEY, "Authorization": f"Bearer {KEY}", "Content-Type": "application/json",
            "Prefer": "resolution=merge-duplicates,return=representation"})
        tg("sendMessage", {"chat_id": CID, "text": f"💎 {email} -> Pro aktif sampai {exp[:10]} (+{hari} hari)"})
        continue

    last = sb("GET", "/rest/v1/dm_chat?sender=eq.user&order=created_at.desc&limit=1&select=email")
    if not last:
        tg("sendMessage", {"chat_id": CID, "text": "⚠️ Tidak ada thread chat untuk dibalas."})
        continue
    email = last[0]["email"]
    sb("POST", "/rest/v1/dm_chat", {"email": email, "sender": "owner", "msg": text, "handled": True})
    sb("PATCH", f"/rest/v1/dm_chat?email=eq.{email}&sender=eq.user&handled=eq.false", {"handled": True})
    tg("sendMessage", {"chat_id": CID, "text": f"✅ Terkirim ke {email}: {text[:80]}"})

new_off = max(u["update_id"] for u in updates) + 1
with open(OFF_FILE, "w") as f:
    f.write(str(new_off))
subprocess.run(["git", "config", "user.name", "github-actions"], check=True)
subprocess.run(["git", "config", "user.email", "actions@github.com"], check=True)
subprocess.run(["git", "add", OFF_FILE], check=True)
c = subprocess.run(["git", "commit", "-qm", f"tg offset {new_off} [skip ci]"])
if c.returncode == 0:
    subprocess.run(["git", "push", "-q"], check=True)
print(f"{len(updates)} balasan terkirim, offset -> {new_off}")
