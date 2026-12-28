// DuitMate Bot — Baileys (WhatsApp) mini bot
// Jalankan: node bot.js — QR muncul di terminal, scan dari HP lain (WhatsApp > Perangkat tertaut)
const { default: makeWASocket, useMultiFileAuthState, fetchLatestBaileysVersion } = require('@whiskeysockets/baileys');
const { Boom } = require('@hapi/boom');
const qrcode = require('qrcode-terminal');

const PREFIX = '/';
const FAQ = {
  pro: '💎 *DuitMate Pro* — Rp10.000/bulan\n\nBenefit: AI chat penuh, briefing harian, scan QRIS, PDF laporan, dan banyak lagi.\nCara beli: buka app > tab Alat > DuitMate Pro > scan QRIS.\nCoba dulu? Kirim *trial* untuk gratis 3 hari! 🎁',
  trial: '🎁 Trial Pro 3 hari!\nBuka https://veey66.github.io > login Cloud Sync > tab Alat > DuitMate Pro > tombol *Coba 3 hari*.',
  faq: '❓ *FAQ DuitMate*\n- Data aman? Ya, tersimpan di perangkat & cloud-mu sendiri.\n- Gratis? Ya, fitur inti gratis selamanya.\n- Pro? Kirim *pro* untuk info lengkap.',
  error: '😅 Waduh ada kendala? Coba:\n1. Refresh app (tutup & buka)\n2. Cek koneksi internet\n3. Alat > Backup dulu datanya\nMasih error? Ceritakan masalahnya di sini, nanti dibantu! 🙏',
  web: '🌐 Link penting:\n- App: https://veey66.github.io\n- Info Pro: https://veey66.github.io/promo.html\n- Changelog: https://veey66.github.io/changelog.html'
};

async function start() {
  const { state, saveCreds } = await useMultiFileAuthState('auth');
  const { version } = await fetchLatestBaileysVersion();
  const sock = makeWASocket({ version, auth: state });
  sock.ev.on('creds.update', saveCreds);
  sock.ev.on('connection.update', (u) => {
    if (u.qr) { console.log('📱 Scan QR ini:'); qrcode.generate(u.qr, { small: true }); }
    if (u.connection === 'open') console.log('✅ Bot terhubung!');
    if (u.connection === 'close') {
      const code = u.lastDisconnect?.error?.output?.statusCode;
      if (code !== 401) start(); // auto reconnect, kecuali logged out
      else console.log('❌ Sesi logout. Hapus folder auth lalu scan ulang.');
    }
  });
  sock.ev.on('messages.upsert', async ({ messages, type }) => {
    if (type !== 'notify') return;
    const m = messages[0];
    if (!m.message || m.key.fromMe) return;
    const text = (m.message.conversation || m.message.extendedTextMessage?.text || '').trim().toLowerCase();
    const jid = m.key.remoteJid;
    let reply = null;
    if (text.startsWith(PREFIX)) {
      const cmd = text.slice(PREFIX.length).split(' ')[0];
      reply = FAQ[cmd] || null;
      if (cmd === 'ping') reply = '🏓 Pong! Bot online ✅';
      if (cmd === 'menu') reply = '📋 *Menu*\n/pro — info DuitMate Pro\n/trial — trial 3 hari\n/faq — pertanyaan umum\n/error — bantuan masalah\n/web — link penting\n/ping — cek bot hidup';
    } else if (/^(halo|hai|hi|assalam|selamat)/.test(text)) {
      reply = 'Halo! 👋 Aku asisten DuitMate. Ketik *menu* untuk lihat perintah.';
    }
    if (reply) await sock.sendMessage(jid, { text: reply });
  });
}
start();
