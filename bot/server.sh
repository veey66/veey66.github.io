#!/data/data/com.termux/files/usr/bin/bash
# Mini server DuitMate di HP bekas: Termux + Tailscale + backup cron
set -e
echo "=== 1/4 Install paket ==="
pkg update -y
pkg install -y nodejs-lts git openssh termux-services tsu
# Tailscale: akses HP dari mana saja (laptop/HP lain) tanpa setup router
pkg install -y tailscale
echo "=== 2/4 Aktifkan tailscale ==="
tailscaled --tun=userspace-networking --socks5-server=localhost:1055 &
sleep 3
tailscale up --hostname=duitmate-server
echo ""
echo "👉 BUKA LINK DI ATAS untuk login Tailscale (gratis, 1 akun)"
echo "   Setelah login, HP ini bisa diakses via hostname: duitmate-server"
echo ""
echo "=== 3/4 Folder server ==="
mkdir -p ~/backup-dm ~/logs
echo "=== 4/4 Cron backup harian (jam 2 pagi) ==="
cat > ~/backup-dm/backup.sh <<'EOF'
#!/data/data/com.termux/files/usr/bin/bash
# Backup data DuitMate (dari localStorage via app > Alat > Backup) 
# Tempatkan file backup.json hasil ekspor ke folder ini, skrip ini merapikan & arsipkan
cd ~/backup-dm
T=$(date +%Y%m%d)
[ -f backup.json ] && cp backup.json "arsip-$T.json" && echo "$(date) backup ok" >> ~/logs/backup.log
# hapus arsip > 60 hari
find . -name 'arsip-*.json' -mtime +60 -delete
EOF
chmod +x ~/backup-dm/backup.sh
mkdir -p ~/.termux && echo "service cronie enable" >/dev/null
pkg install -y cronie
crontab -l 2>/dev/null | grep -v backup.sh > /tmp/c || true
echo "0 2 * * * bash ~/backup-dm/backup.sh" >> /tmp/c && crontab /tmp/c
crond
echo ""
echo "✅ MINI SERVER SIAP!"
echo "   - Akses: tailscale (hostname duitmate-server)"
echo "   - Backup cron harian 02:00 aktif"
echo "   - Lanjut bot WA: bash <(curl -s https://veey66.github.io/bot/install.sh)"
