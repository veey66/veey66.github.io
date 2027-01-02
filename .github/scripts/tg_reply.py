#!/usr/bin/env python3
"""Jembatan balasan: pesan Telegram pemilik -> chat DuitMate (jalan di GitHub Actions).
Offset getUpdates disimpan di .github/tg_offset.txt dan di-commit balik ke repo."""
import os, json, subprocess, urllib.request, urllib.parse, urllib.error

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
           and u["message"]["chat"]["id"] == int(CID)
           and not u["message"]["text"].startswith("/")]

if not updates:
    raise SystemExit(0)  # tidak ada pesan baru -> diam

for u in updates:
    text = u["message"]["text"].strip()[:500]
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
