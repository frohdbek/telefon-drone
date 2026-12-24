// Uzaktan yarışın kuralları: hazır olma, ortak başlangıç, sıralama, kopma.  Çalıştır:  node test_uzak.js
const test = require('node:test');
const assert = require('node:assert');
const {UZAK, haritaImza, durumTemizle, YarisOdasi, Yarisci, RakipYolu} = require('./app/uzak.js');
const {HARITALAR, Yaris, gunlukHarita} = require('./app/ucus.js');

// n bilgisayarlı sahte ağ. Her bilgisayarın saati farklı, paketler gecikmeli gelir.
class Ag {
  constructor(n, gecikme = 0.08) {
    this.t = 1000; this.gecikme = gecikme; this.kuyruk = []; this.son = -1;
    this.oda = new YarisOdasi('yaris', 7);
    this.pc = Array.from({length: n}, (_, i) => ({i, saat: i * 5000, y: new Yarisci(), arm: false, bagli: true, telefon: true, imza: 7,
      yaris: {gecilen: 0, basarisiz: false, sonuc: 0}, ucus: {x: i, y: 0, z: 0, yon: 0, pitch: 0, roll: 0}, c: {}, kalkis: null}));
    for (let i = 1; i < n; i++) this.oda.katil('k' + i, this.t);
    this.ilerle(1);
  }
  ilerle(sure) {
    for (const bitis = this.t + sure; this.t < bitis - 1e-9;) {
      this.t += 0.02;
      const gonder = this.t - this.son >= UZAK.PAKET;
      if (gonder) this.son = this.t;
      for (const p of this.pc) {
        const s = this.t + p.saat, gec = p.i ? this.gecikme : 0;
        p.c = p.y.adim(p.arm, s);
        if (p.c.saat && p.kalkis === null) p.kalkis = this.t;
        if (!gonder || !p.bagli) continue;
        const d = JSON.parse(JSON.stringify(p.y.durum({ucus: p.ucus, yaris: p.yaris, k: {arm: p.arm, gaz: 0}, telefon: p.telefon, harita: 'yaris', imza: p.imza}, s)));
        const kim = p.i ? this.oda.bul('k' + p.i) : this.oda.bul('ev');
        this.kuyruk.push([this.t + gec, () => this.oda.al(kim, d, this.t)]);
      }
      this.oda.adim(this.t);
      if (gonder) for (const p of this.pc) if (p.bagli) {
        const paket = JSON.parse(JSON.stringify(this.oda.paket(p.i + 1, this.t)));
        this.kuyruk.push([this.t + (p.i ? this.gecikme : 0), () => p.y.al(paket, this.t + p.saat)]);
      }
      const gelen = this.kuyruk.filter(x => x[0] <= this.t);
      this.kuyruk = this.kuyruk.filter(x => x[0] > this.t);
      for (const x of gelen) x[1]();
    }
  }
  arm(...kim) { for (const i of kim) this.pc[i].arm = true; }
  bitir(i, sonuc, ek = {}) { Object.assign(this.pc[i].yaris, {gecilen: 12, sonuc, ...ek}); this.pc[i].y.bitti(this.pc[i].yaris); }
}

test('herkes ARM edene kadar yarış başlamaz, ARM eden yerde bekler', () => {
  const a = new Ag(3);
  a.arm(0, 1); a.ilerle(2);
  assert.equal(a.oda.asama, 'bekle');
  assert.ok(a.pc[0].c.bekle && a.pc[1].c.bekle);
  a.arm(2); a.ilerle(0.5);
  assert.equal(a.oda.asama, 'yaris');
});
test('tek başına yarış başlamaz', () => {
  const a = new Ag(1); a.arm(0); a.ilerle(5);
  assert.equal(a.oda.asama, 'bekle'); assert.ok(a.pc[0].c.bekle);
});
test('saatler farklı ve ağ gecikmeli olsa da başlangıç aynı ana denk gelir', () => {
  const a = new Ag(4, 0.12);
  a.arm(0, 1, 2, 3); a.ilerle(8);
  const k = a.pc.map(p => p.kalkis);
  assert.ok(k.every(x => x !== null), String(k));
  assert.ok(Math.max(...k) - Math.min(...k) < 0.06, k.join(' '));
});
test('bitirenler süreye, kalanlar kapıya göre sıralanır; sonuç yeni ARM ile bozulmaz', () => {
  const a = new Ag(3);
  a.arm(0, 1, 2); a.ilerle(8);
  a.pc[2].yaris.gecilen = 5; a.ilerle(1);
  a.bitir(0, 40); a.ilerle(1); a.bitir(1, 38.5); a.ilerle(1);        // geç bitiren daha iyi süreyle (bonus) önde
  assert.deepEqual(a.oda.siralama().map(s => s.no), [2, 1, 3]);
  a.pc[1].arm = false; a.ilerle(0.2); a.pc[1].yaris.gecilen = 0; a.arm(1); a.ilerle(1);
  assert.ok(a.pc[1].c.bekle, 'bitiren yeni yarışı yerde bekler');
  assert.equal(a.oda.asama, 'yaris');
  assert.deepEqual(a.oda.siralama().map(s => [s.no, s.gecilen]), [[2, 12], [1, 12], [3, 5]]);
  a.ilerle(UZAK.SON);
  assert.equal(a.oda.asama, 'bitti', 'ilk bitenden 60 sn sonra yarış kapanır');
});
test('bittikten sonra uçmayı sürdüren yeni yarışı kendiliğinden başlatmaz', () => {
  const a = new Ag(2);
  a.arm(0, 1); a.ilerle(8); a.bitir(0, 30); a.bitir(1, 31); a.ilerle(5);
  assert.equal(a.oda.asama, 'bitti'); assert.equal(a.oda.no, 1);
  assert.ok(!a.pc[0].c.bekle);
  a.pc[0].arm = a.pc[1].arm = false; a.ilerle(0.5); a.arm(0, 1); a.ilerle(8);
  assert.equal(a.oda.no, 2); assert.ok(a.pc[0].c.saat && a.pc[1].c.saat);
});
test('yarış ortasında motor kesilirse saat işler, yeniden ARM kaldığı yerden sürdürür', () => {
  const a = new Ag(2);
  a.arm(0, 1); a.ilerle(8);
  a.pc[1].arm = false; a.ilerle(1);
  assert.ok(a.pc[1].c.saat); assert.ok(!a.pc[1].c.bekle);
  a.pc[1].arm = true; a.pc[1].c = {}; a.t += 0.02;
  const c = a.pc[1].y.adim(true, a.t + a.pc[1].saat);
  assert.deepEqual([c.bastan, c.bekle, c.devam], [false, false, true]);
});
test('geri sayım sırasında durup yeniden ARM etmek öne geçirmez', () => {
  const a = new Ag(2);
  a.arm(0, 1); a.ilerle(2.6);                                          // geri sayım içi
  a.pc[1].arm = false; a.ilerle(0.1); a.arm(1); a.ilerle(0.1);
  assert.ok(a.pc[1].c.bekle); a.ilerle(4); assert.ok(!a.pc[1].c.bekle);
  assert.ok(Math.abs(a.pc[0].kalkis - a.pc[1].kalkis) < 0.06);
});
test('kopan yarışçı ötekileri bekletmez, kısa kopuşta yarışı sürer', () => {
  const a = new Ag(2);
  a.arm(0, 1); a.ilerle(8);
  a.pc[1].bagli = false; a.oda.ayril('k1', a.t); a.ilerle(4);
  a.bitir(0, 30); a.ilerle(1);
  assert.equal(a.oda.asama, 'yaris', 'dönebilir');
  assert.equal(a.oda.katil('k1', a.t).no, 2); a.pc[1].bagli = true; a.ilerle(1);
  a.bitir(1, 45); a.ilerle(1);
  assert.equal(a.oda.asama, 'bitti'); assert.equal(a.oda.siralama().length, 2);
  a.pc[1].bagli = false; a.oda.ayril('k1', a.t); a.ilerle(UZAK.BIRAK + 1);
  assert.equal(a.oda.liste.length, 1);
});
test('5. bilgisayar giremez, hakemin kimliği alınamaz', () => {
  const o = new YarisOdasi('yaris', 1);
  assert.equal(o.katil('ev', 0), null);
  assert.deepEqual(['a', 'b', 'c', 'd'].map(k => o.katil(k, 0)?.no ?? null), [2, 3, 4, null]);
});
test('haritası farklı (eski sürüm) yarışçı hazır sayılmaz; yarışta harita değişmez', () => {
  const a = new Ag(2); a.pc[1].imza = 8;
  a.arm(0, 1); a.ilerle(3);
  assert.equal(a.oda.asama, 'bekle');
  a.pc[1].imza = 7; a.ilerle(1);
  assert.equal(a.oda.asama, 'yaris'); assert.equal(a.oda.haritaSec('gece', 1), false);
});
test('bozuk paketler yok sayılır', () => {
  const o = new YarisOdasi('yaris', 1), y = new Yarisci();
  for (const p of [null, 5, {}, {tip: 'yarisci', t: 1, k: [1, 2]}, {tip: 'yarisci', t: 1, k: [1, 2, 3, 4, 5, null]}, {tip: 'yarisci', t: 'x', k: [0, 0, 0, 0, 0, 0]}])
    assert.equal(o.al(o.liste[0], p, 0), false);
  for (const p of [null, {tip: 'oda'}, {...o.paket(1, 0), ben: 9}, {...o.paket(1, 0), asama: '<b>'}]) assert.equal(y.al(p, 0), false);
  assert.equal(durumTemizle({tip: 'yarisci', t: 1, k: [0, 0, 0, 0, 0, 0], gecilen: -3, gaz: 1e9}).gaz, 100);
});
test('rakip düzensiz paketlerle de akıcı ve geri sıçramadan ilerler', () => {
  const r = new RakipYolu(), paket = [];
  for (let i = 0; i < 60; i++) paket.push([i * 0.066 + 0.05 + (i * 7 % 5) * 0.015, i * 0.066]);     // varış, damga
  let once = null, enBuyuk = 0;
  for (let t = 0; t < 3.5; t += 1 / 60) {
    for (const p of paket) if (p[0] <= t && !p.ok) { p.ok = true; r.ekle(p[1] + 900, [0, 0, -5 * p[1], 359 + p[1], 0, 0], t); }
    if (t < 0.5) { r.al(t); continue; }                    // ilk paketlerde saat farkı oturur
    const z = r.al(t)[2];
    if (once !== null) { assert.ok(z <= once + 1e-9); enBuyuk = Math.max(enBuyuk, once - z); }
    once = z;
  }
  assert.ok(enBuyuk < 0.2, String(enBuyuk));
});
test('harita imzası: aynı harita aynı, ayrı günün pisti farklı', () => {
  assert.equal(haritaImza(HARITALAR.yaris), haritaImza(HARITALAR.yaris));
  assert.notEqual(haritaImza(gunlukHarita(20261223)), haritaImza(gunlukHarita(20261224)));
  assert.equal(new Set(Object.values(HARITALAR).map(haritaImza)).size, Object.keys(HARITALAR).length);
});
test('donan cihazın yarış saati geri kalmaz', () => {
  const y = new Yarisci(), saat = new Yaris(HARITALAR.yaris), uzakta = {x: 0, y: 1, z: 50};
  Object.assign(y, {oda: {asama: 'yaris', katilan: [1], ben: 1}, basla: 10, yarisNo: 1});
  let t = 13;                                                  // BAŞLA anı
  const kare = gecen => { t += gecen; y.saatYaz(saat, y.adim(true, t), gecen); const dt = Math.min(gecen, 0.25); saat.adim(uzakta, uzakta, dt); };
  for (let i = 0; i < 60; i++) kare(1 / 60);
  kare(5);                                                      // 5 sn donma
  for (let i = 0; i < 60; i++) kare(1 / 60);
  assert.ok(Math.abs(saat.sure - 7) < 0.02, String(saat.sure));
});
test('Gerçekçi ve Kolay mod aynı odada yarışamaz, mod değişince eski sonuç silinir', () => {
  const H = HARITALAR.yaris, o = new YarisOdasi('yaris', haritaImza(H));
  assert.notEqual(haritaImza(H), haritaImza(H, true));
  o.asama = 'bitti';
  o.haritaSec('yaris', haritaImza(H, true), false, true);
  assert.equal(o.asama, 'bekle'); assert.equal(o.paket(1, 0).gercek, true);
});
test('yarış saati BAŞLA ile işler (uzaktan yarış), normal turda ilk kapıyla', () => {
  const uzakta = {x: 0, y: 1, z: 50}, a = new Yaris(HARITALAR.yaris), b = new Yaris(HARITALAR.yaris);
  b.hemen = true;
  a.adim(uzakta, uzakta, 1); b.adim(uzakta, uzakta, 1);
  assert.deepEqual([a.sure, b.sure], [0, 1]);
});
