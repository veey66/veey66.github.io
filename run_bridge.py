#!/usr/bin/env python3
"""Jembatan /run: eksekusi perintah dari bot Telegram (@duitmatenotif_bot).
Baca dm_jobs?status=new -> bash -c <cmd> (timeout 60s) -> kirim hasil ke Telegram -> tandai done.
Jalankan: python3 /workspace/dm/run_bridge.py   (cron sisiku, [SILENT] bila kosong)
"""
import json, os, subprocess, urllib.request, urllib.parse

DM = "/workspace/dm"
env = {}
with open(os.path.join(DM, ".env")) as f:
    for line in f:
        line = line.strip()
        if "=" in line and not line.startswith("#"):
            k, v = line.split("=", 1)
            env[k] = v.strip()

URL = env.get("SUPABASE_URL", "").rstrip("/")
KEY = env.get("SUPABASE_SERVICE_KEY", "")
TG = env.get("TG_BOT_TOKEN", "")
CHAT = env.get("TG_CHAT_ID", "5532487749")
assert KEY.startswith("eyJ") and TG, "env tidak lengkap"

BLOCKED = ("rm -rf /", "mkfs", "dd if=", "shutdown", "reboot", ":(){ :|:&", "chmod -R 777 /")
H = {"apikey": KEY, "Authorization": f"Bearer {KEY}", "Content-Type": "application/json"}

def api(method, path, body=None):
    data = json.dumps(body).encode() if body is not None else None
    r = urllib.request.Request(URL + path, data=data, headers=H, method=method)
    with urllib.request.urlopen(r, timeout=30) as res:
        raw = res.read().decode()
        return json.loads(raw) if raw else []

def tg_send(text):
    data = urllib.parse.urlencode({"chat_id": CHAT, "text": text[:3800]}).encode()
    urllib.request.urlopen(urllib.request.Request(
        f"https://api.telegram.org/bot{TG}/sendMessage", data=data), timeout=30)

jobs = api("GET", "/rest/v1/dm_jobs?status=eq.new&order=created_at.asc&limit=5")
for j in jobs:
    cmd = (j.get("cmd") or "").strip()
    if any(b in cmd.lower() for b in BLOCKED):
        out = "⛔ Perintah diblokir (berbahaya)."
    else:
        try:
            p = subprocess.run(["bash", "-c", cmd], capture_output=True, text=True, timeout=60,
                               cwd=DM)
            out = (p.stdout or "") + (("\n[stderr]\n" + p.stderr) if p.stderr.strip() else "")
            out = out.strip() or f"(kosong, exit={p.returncode})"
        except subprocess.TimeoutExpired:
            out = "⏰ Timeout 60 detik — perintah dihentikan."
        except Exception as e:
            out = f"⛔ Error: {e}"
    api("PATCH", f"/rest/v1/dm_jobs?id=eq.{j['id']}", {"status": "done", "output": out[:3800]})
    tg_send(f"🖥️ $ {cmd[:200]}\n\n{out[:3500]}")

if not jobs:
    print("[SILENT]")
