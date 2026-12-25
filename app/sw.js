// Service worker: oyunun dosyalarını telefonda saklar, tek cihaz modu internetsiz de açılır.
// Kural: internet varsa HER ZAMAN sunucudaki güncel dosya, yoksa saklanan kopya.
// Neden önce saklanan değil: eski pist.js ile yeni ucus.js karışırsa oyun bozulur.
const DEPO = 'telefon-drone-8';
const DOSYALAR = ['./', 'index.html', 'manifest.json', 'arayuz.css', 'kroki.js', 'dil.js', 'hareket.js', 'pid.js', 'ucus.js', 'kumanda.js', 'joystick.js', 'figur.js', 'esles.js', 'uzak.js',
  'pist.js', 'manzara.js', 'manzara_arac.js', 'manzara_gece.js', 'manzara_kanyon.js', 'manzara_sehir.js', 'manzara_orman.js',
  'manzara_salon.js', 'manzara_yaris.js', 'manzara_selale.js', 'manzara_poligon.js', 'tank.js', 'bodycam.js', 'three.module.min.js', 'kutuphane/peerjs.min.js', 'gizlilik.html',
  'simge/simge-192.png', 'simge/simge-512.png',
  ...['egitim', 'yaris', 'kapali', 'zaman', 'tank', 'gece', 'orman', 'sehir', 'kanyon', 'selale', 'hayatta', 'gunluk'].map(h => `kapak/${h}.webp`)];

self.addEventListener('install', o => {
  o.waitUntil(caches.open(DEPO).then(d => d.addAll(DOSYALAR.map(y => new Request(y, {cache: 'no-cache'})))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', o => {
  o.waitUntil(caches.keys().then(l => Promise.all(l.filter(a => a.startsWith('telefon-drone-') && a !== DEPO).map(a => caches.delete(a)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', o => {
  const adres = new URL(o.request.url);
  if (o.request.method !== 'GET' || adres.origin !== location.origin) return;      // PeerJS sunucusuna karışma
  adres.search = '';                                                                 // oda kodu depoya yazılmasın
  o.respondWith((async () => {
    const depo = await caches.open(DEPO);
    try {
      const cevap = await fetch(o.request, {cache: 'no-cache'});
      if (cevap.ok && !cevap.redirected) o.waitUntil(depo.put(adres.href, cevap.clone()));
      return cevap;
    } catch (hata) {
      const eski = await depo.match(adres.href);
      if (eski) return eski;
      throw hata;
    }
  })());
});
