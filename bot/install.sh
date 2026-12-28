#!/data/data/com.termux/files/usr/bin/bash
# Setup mini server + bot WA di Termux
set -e
pkg update -y && pkg install -y nodejs-lts git openssh
mkdir -p ~/duitmate-bot && cd ~/duitmate-bot
curl -sL -o bot.js https://veey66.github.io/bot/bot.js
npm init -y >/dev/null
npm install @whiskeysockets/baileys @hapi/boom qrcode-terminal
echo "=== Selesai! Jalankan: cd ~/duitmate-bot && node bot.js ==="
