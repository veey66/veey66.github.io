#!/usr/bin/env python3
"""Notifikasi lengkap DuitMate -> bot Telegram pemilik (GitHub Actions).
State anti-spam disimpan di .github/notify_state.json, di-commit balik ke repo."""
import os, json, subprocess, urllib.request, urllib.parse, urllib.error
from datetime import datetime, timedelta, timezone

URL = os.environ["SB_URL"]; KEY = os.environ["SB_KEY"].strip()
TG = os.environ["TG_BOT_TOKEN"].strip(); CID = os.environ["TG_CHAT_ID"].strip()
STATE_FILE = ".github/notify_state.json"
H = {"apikey": KEY, "Authorization": f"Bearer {KEY}", "Content-Type": "application/json"}
now = datetime.now(timezone.utc)


def sb(method, path, body=None):
    r = urllib.request.Request(URL + path, method=method,
        data=json.dumps(body).encode() if body else None, headers=H)
    with urllib.request.urlopen(r) as res:
        raw = res.read().decode()
        return json.loads(raw) if raw else []


def tg_send(text):
    data = urllib.parse.urlencode({"chat_id": CID, "text": text[:4000]}).encode()
    with urllib.request.urlopen(f"https://api.telegram.org/bot{TG}/sendMessage", data=data) as res:
        return json.loads(res.read().decode())


state = {"feedback_ids": [], "order_codes": [], "pro_warned": [], "up": True}
if os.path.exists(STATE_FILE):
    try:
        state.update(json.load(open(STATE_FILE)))
    except Exception:
        pass

msgs = []

# 1. Chat user baru
try:
    chats = sb("GET", "/rest/v1/dm_chat?sender=eq.user&handled=eq.false&order=created_at.asc")
    if chats:
        lines = ["💬 Chat baru di DuitMate:"]
        for r in chats:
            t = str(r.get("created_at", ""))[5:16].replace("T", " ")
            lines.append(f"• {t} | {r.get('email','?')} | {str(r.get('msg'))[:80]}")
        lines.append("(balas via bot ini / GitHub / app)")
        msgs.append("\n".join(lines))
        for r in chats:
            sb("PATCH", f"/rest/v1/dm_chat?id=eq.{r['id']}", {"handled": True})
except urllib.error.HTTPError as e:
    print("chat err", e.code)

# 2. Feedback baru
try:
    fb = sb("GET", "/rest/v1/dm_feedback?status=eq.new&order=created_at.desc&limit=20")
    new_fb = [r for r in fb if str(r["id"]) not in [str(x) for x in state["feedback_ids"]]]
    if new_fb:
        lines = ["📬 Feedback baru:"]
        for r in new_fb[:10]:
            t = str(r.get("created_at", ""))[5:16].replace("T", " ")
            lines.append(f"• {t} | {r.get('email','?')} | {str(r.get('msg'))[:60]}")
        msgs.append("\n".join(lines))
        state["feedback_ids"] = ([str(x) for x in state["feedback_ids"]] +
                                 [str(r["id"]) for r in new_fb])[-200:]
except urllib.error.HTTPError as e:
    print("feedback err", e.code)

# 3. Order pending baru (Saweria)
try:
    od = sb("GET", "/rest/v1/dm_orders?status=eq.pending&order=created_at.desc&limit=20")
    new_od = [r for r in od if r["code"] not in state["order_codes"]]
    if new_od:
        lines = ["💳 Order pending (Siapin Pro-nya!):"]
        for r in new_od[:10]:
            t = str(r.get("created_at", ""))[5:16].replace("T", " ")
            lines.append(f"• {r['code']} | {r.get('email','?')} | Rp{r.get('amount','?')} | {t}")
        msgs.append("\n".join(lines))
        state["order_codes"] = (state["order_codes"] + [r["code"] for r in new_od])[-200:]
except urllib.error.HTTPError as e:
    print("order err", e.code)

# 4. User Pro hampir habis (< 2 hari)
try:
    pro = sb("GET", "/rest/v1/pro_users?order=expires_at.asc&limit=50")
    soon = []
    for r in pro:
        try:
            exp = datetime.fromisoformat(str(r["expires_at"]).replace(" ", "T").replace("+00:00", "+00:00"))
            if exp.tzinfo is None:
                exp = exp.replace(tzinfo=timezone.utc)
            if now < exp <= now + timedelta(days=2):
                key = f"{r['email']}|{str(r['expires_at'])[:10]}"
                if key not in state["pro_warned"]:
                    soon.append(f"• {r['email']} habis {str(r['expires_at'])[:10]}")
                    state["pro_warned"].append(key)
        except Exception:
            pass
    state["pro_warned"] = state["pro_warned"][-100:]
    if soon:
        msgs.append("⏳ Pro hampir habis:\n" + "\n".join(soon) + "\n(aktifkan: GitHub panel -> aktifkan-pro)")
except urllib.error.HTTPError as e:
    print("pro err", e.code)

# 5. Website down / pulih
try:
    with urllib.request.urlopen("https://veey66.github.io/", timeout=20) as res:
        body = res.read().decode("utf-8", "ignore")
        up = res.status == 200 and "DuitMate" in body
except Exception:
    up = False
if up != state["up"]:
    if up:
        msgs.append("✅ Website DuitMate PULIH — online lagi!")
    else:
        msgs.append("🔴 WEBSITE DOWN! https://veey66.github.io tidak merespons. Cek GitHub Actions/CRON.md.")
    state["up"] = up

if not msgs:
    raise SystemExit(0)

for m in msgs:
    try:
        tg_send(m)
    except urllib.error.HTTPError as e:
        print("tg err", e.code, e.read().decode()[:150])

with open(STATE_FILE, "w") as f:
    json.dump(state, f)
subprocess.run(["git", "config", "user.name", "github-actions"], check=True)
subprocess.run(["git", "config", "user.email", "actions@github.com"], check=True)
subprocess.run(["git", "add", STATE_FILE], check=True)
c = subprocess.run(["git", "commit", "-qm", f"notify state [skip ci] {now:%Y%m%d%H%M}"])
if c.returncode == 0:
    subprocess.run(["git", "push", "-q"], check=True)
print(f"{len(msgs)} notifikasi terkirim")
