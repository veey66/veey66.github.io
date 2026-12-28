#!/data/data/com.termux/files/usr/bin/bash
# bot-dm.sh — pasang & jalankan bot WA di HP bekas (lewat HP utama)
# Pakai: bash bot-dm.sh <ip:port>
set -e
IP="$1"
[ -z "$IP" ] && echo "Pemakaian: bash bot-dm.sh <ip:port>" && exit 1
bash "$(dirname "$0")/kirim-dm.sh" "$IP" "curl -sL -o install-bot.sh https://veey66.github.io/bot/install.sh; bash install-bot.sh; cd ~/duitmate-bot; node bot.js"
echo "📱 Lihat layar HP bekas: QR WA akan muncul — scan dari HP utama (WA > Perangkat tertaut)"
