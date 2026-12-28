#!/data/data/com.termux/files/usr/bin/bash
# kirim-dm.sh — kirim perintah ke Termux di HP bekas
# Pakai: bash kirim-dm.sh <ip:port> 'perintah'
set -e
IP="$1"; CMD="$2"
[ -z "$IP" ] && echo "Pemakaian: bash kirim-dm.sh <ip:port> 'perintah'" && exit 1
[ -z "$CMD" ] && read -p "Perintah: " CMD
adb connect "$IP" >/dev/null 2>&1
adb -s "$IP" shell am start -n com.termux/.HomeActivity
sleep 3
adb -s "$IP" shell input text "$(echo "$CMD" | sed 's/ /%s/g')"
sleep 1
adb -s "$IP" shell input keyevent 66
echo "✅ Terkirim: $CMD"
