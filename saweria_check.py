#!/usr/bin/env python3
"""Cek order Saweria pending baru -> stdout untuk cron (deliver ke chat ini).
Dedupe pakai /workspace/dm/.saweria_seen.json. Tidak ada yang baru = stdout kosong."""
import os, json, urllib.request

ENV = "/workspace/dm/.env"
SEEN = "/workspace/dm/.saweria_seen.json"
cfg = {}
for line in open(ENV):
    if "=" in line:
        k, v = line.strip().split("=", 1)
        cfg[k] = v
URL, KEY = cfg["SUPABASE_URL"], cfg["SUPABASE_SERVICE_KEY"]

seen = []
if os.path.exists(SEEN):
    try:
        seen = json.load(open(SEEN))
    except Exception:
        seen = []

H = {"apikey": KEY, "Authorization": f"Bearer {KEY}", "Content-Type": "application/json"}
r = urllib.request.Request(URL + "/rest/v1/dm_orders?status=eq.pending&order=created_at.asc&limit=20", headers=H)
rows = json.loads(urllib.request.urlopen(r, timeout=20).read())

new = [x for x in rows if x["code"] not in seen]
if not new:
    raise SystemExit(0)

lines = ["💳 Order Saweria PENDING:"]
for x in new:
    lines.append(f"• {x['code']} | {x.get('email','?')} | Rp{x.get('amount','?')} | {str(x.get('created_at'))[5:16]}")
lines.append("Cek Saweria app → kalau udah dibayar, aktifkan Pro via bot: /ok <kode>")
print("\n".join(lines))

with open(SEEN, "w") as f:
    json.dump(sorted(set(seen + [x["code"] for x in new]))[-200:], f)
