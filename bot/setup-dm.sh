#!/data/data/com.termux/files/usr/bin/bash
# setup-dm.sh — kendalikan HP bekas dari HP utama (tanpa PC)
# Pakai: bash setup-dm.sh 192.168.1.5:5555   (IP:port dari Opsi pengembang HP bekas)
set -e
IP="$1"
[ -z "$IP" ] && echo "Pemakaian: bash setup-dm.sh <ip:port> — contoh: bash setup-dm.sh 192.168.1.5:5555" && exit 1
echo "[1/5] Hubungkan adb ke $IP ..."
adb connect "$IP"
adb devices | grep -q "$IP" || { echo "❌ Gagal terhubung. Cek: WiFi sama, debugging WiFi aktif, port benar."; exit 1; }
echo "[2/5] Install Tailscale di HP utama juga (untuk akses permanen)..."
pkg install -y tailscale 2>/dev/null || true
echo "[3/5] Buka Termux di HP bekas..."
adb -s "$IP" shell am start -n com.termux/.HomeActivity
sleep 5
echo "[4/5] Kirim perintah installer mini server..."
CMD='curl -sL -o server.sh https://veey66.github.io/bot/server.sh; bash server.sh'
adb -s "$IP" shell input text "$(echo "$CMD" | sed 's/ /%s/g')"
sleep 2
adb -s "$IP" shell input keyevent 66
echo "[5/5] Installer berjalan di HP bekas — pantau lewat layarnya (atau skip, cek bertahap)."
echo ""
echo "✅ Selesai! Nanti untuk kirim perintah lain, pakai: bash kirim-dm.sh $IP 'perintahmu'"
