// Kendi eşleşme (sinyal) sunucumuz. Oyun verisi buradan geçmez, yalnızca ilk tanışma.
// Kurulum: cd sunucu && npm install peer && node eslesme_sunucu.js
// Ortam değişkenleri: PORT (varsayılan 9000), ANAHTAR (varsayılan peerjs)
// Önünde HTTPS sağlayan bir ters vekil (Caddy/nginx/Cloudflare) olmalı: telefon sayfası HTTPS.
const {PeerServer} = require('peer');
const port = Number(process.env.PORT || 9000);
PeerServer({
  port,
  path: '/',
  key: process.env.ANAHTAR || 'peerjs',
  proxied: true,            // ters vekilin arkasında gerçek IP için
  concurrent_limit: 5000,   // aynı anda en çok bağlantı
  alive_timeout: 60000,
  allow_discovery: false,   // kayıtlı kimlikler listelenemesin (oda kodu tahminini zorlaştırır)
});
console.log('Eşleşme sunucusu', port, 'portunda');
