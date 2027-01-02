#!/usr/bin/env python3
"""Notifikasi chat DuitMate via bot Telegram user (jalan di GitHub Actions)."""
import os, json, urllib.request, urllib.parse, urllib.error

URL = os.environ["SB_URL"]; KEY = os.environ["SB_KEY"].strip()
TG = os.environ["TG_BOT_TOKEN"].strip(); CID = os.environ["TG_CHAT_ID"].strip()
H = {"apikey": KEY, "Authorization": f"Bearer {KEY}", "Content-Type": "application/json"}


def sb(method, path, body=None):
    r = urllib.request.Request(URL + path, method=method,
        data=json.dumps(body).encode() if body else None, headers=H)
    with urllib.request.urlopen(r) as res:
        raw = res.read().decode()
        return json.loads(raw) if raw else []


rows = sb("GET", "/rest/v1/dm_chat?sender=eq.user&handled=eq.false&order=created_at.asc")
if not rows:
    raise SystemExit(0)  # tidak ada chat baru -> diam, tanpa notif

lines = ["💬 Chat baru di DuitMate:"]
for r in rows:
    t = str(r.get("created_at", ""))[5:16].replace("T", " ")
    lines.append(f"• {t} | {r.get('email','?')} | {str(r.get('msg'))[:80]}")
lines.append("\nBuka panel admin GitHub atau balas via app untuk merespons 🙏")
text = "\n".join(lines)

api = f"https://api.telegram.org/bot{TG}/sendMessage"
data = urllib.parse.urlencode({"chat_id": CID, "text": text}).encode()
req = urllib.request.Request(api, data=data)
try:
    with urllib.request.urlopen(req) as res:
        out = json.loads(res.read().decode())
        if not out.get("ok"):
            raise SystemExit(f"Telegram error: {out}")
except urllib.error.HTTPError as e:
    raise SystemExit(f"Telegram HTTP {e.code}: {e.read().decode()[:200]}")

for r in rows:
    sb("PATCH", f"/rest/v1/dm_chat?id=eq.{r['id']}", {"handled": True})
print(f"Notif terkirim: {len(rows)} chat baru")
